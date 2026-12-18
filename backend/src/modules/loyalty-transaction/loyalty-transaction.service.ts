import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { loyaltyTierFor } from '../membership/membership.plans';
import { CreateLoyaltyTransactionDto } from './dto/create-loyalty-transaction.dto';
import { LoyaltyTransactionQueryDto } from './dto/loyalty-transaction-query.dto';

type Tx = Prisma.TransactionClient;

export { LOYALTY_TYPES } from './loyalty-types';

interface ProgramRule {
    id: string;
    minAmount: number | null;
    pointsPer100k: number | null;
}

/** Points an amount earns under a program: floor(amount / 100,000) × pointsPer100k, if amount ≥ minAmount. */
export function pointsForAmount(amount: number, program?: ProgramRule | null): number {
    if (!program?.pointsPer100k || program.pointsPer100k <= 0 || !(amount > 0)) return 0;
    if (program.minAmount && amount < program.minAmount) return 0;
    return Math.floor(amount / 100_000) * program.pointsPer100k;
}

interface InvoiceForPoints {
    id: string;
    bookingId: string;
    customerId: string;
    status: string;
    totalAmount: number;
    depositApplied: number;
}

@Injectable()
export class LoyaltyTransactionService {
    constructor(
        private prisma: PrismaService,
        private audit: AuditLogService
    ) { }

    // ===== Shared helpers (static so BillingService can call them inside its transaction) =====

    /**
     * The program that awards points: the most recently created one with pointsPer100k > 0
     * (LoyaltyProgram has no active flag; admins keep one current program).
     */
    static currentProgram(tx: Tx | PrismaService): Promise<ProgramRule | null> {
        return tx.loyaltyProgram.findFirst({
            where: { pointsPer100k: { gt: 0 } },
            orderBy: { createdAt: 'desc' },
            select: { id: true, minAmount: true, pointsPer100k: true }
        });
    }

    /**
     * Changes the balance by `delta` and recomputes loyaltyTier in the same transaction, so the
     * ledger, the balance and the tier never disagree. A deduction only succeeds while the balance
     * covers it; with `partial` it takes what is left instead (used when taking back earned points
     * the customer already spent). Returns the delta actually applied.
     */
    static async applyPointsTx(tx: Tx, customerId: string, delta: number, partial = false): Promise<number> {
        if (delta < 0) {
            const { count } = await tx.customer.updateMany({
                where: { id: customerId, loyaltyPoints: { gte: -delta } },
                data: { loyaltyPoints: { increment: delta } }
            });
            if (count !== 1) {
                if (!partial) throw new BadRequestException('Insufficient loyalty points');
                const c = await tx.customer.findUnique({ where: { id: customerId }, select: { loyaltyPoints: true } });
                const available = Math.max(c?.loyaltyPoints ?? 0, 0);
                delta = -available;
                if (delta !== 0) {
                    await tx.customer.update({ where: { id: customerId }, data: { loyaltyPoints: { increment: delta } } });
                }
            }
        } else if (delta > 0) {
            await tx.customer.update({ where: { id: customerId }, data: { loyaltyPoints: { increment: delta } } });
        }

        const c = await tx.customer.findUnique({ where: { id: customerId }, select: { loyaltyPoints: true, loyaltyTier: true } });
        if (c) {
            const tier = loyaltyTierFor(Math.max(c.loyaltyPoints, 0));
            if (tier !== c.loyaltyTier) await tx.customer.update({ where: { id: customerId }, data: { loyaltyTier: tier } });
        }
        return delta;
    }

    /**
     * Keeps a booking's earned points and the customer's totalSpent in line with its invoice. Called by
     * BillingService.recalcInvoiceTotals (every payment, refund, surcharge or cancellation goes through
     * it), inside the same transaction. Idempotent: it writes only the difference to what the booking
     * already earned.
     * - PAID: points for the whole bill (totalAmount + depositApplied) under the program the booking
     *   first earned with (else the current one);
     * - refunded below PAID: points for what is still paid;
     * - CANCELLED: everything taken back;
     * - otherwise (not yet paid, or a surcharge added after payment): unchanged.
     */
    static async syncInvoicePointsTx(tx: Tx, invoice: InvoiceForPoints | null | undefined, paid: number) {
        if (!invoice?.bookingId || !invoice.customerId) return;

        await LoyaltyTransactionService.syncTotalSpentTx(tx, invoice.customerId);

        const rows = await tx.loyaltyTransaction.findMany({
            where: { bookingId: invoice.bookingId, type: 'earn' },
            select: { points: true, programId: true },
            orderBy: { createdAt: 'asc' }
        });
        const earned = rows.reduce((s, r) => s + r.points, 0);

        let spent: number | null;
        if (invoice.status === 'CANCELLED') spent = 0;
        else if (invoice.status === 'PAID') spent = invoice.totalAmount + invoice.depositApplied;
        else {
            const refunds = await tx.payment.count({ where: { invoiceId: invoice.id, status: 'SUCCESS', amount: { lt: 0 } } });
            spent = refunds > 0 ? Math.max(paid, 0) + invoice.depositApplied : null;
        }
        if (spent === null) return;

        const firstProgramId = rows.find((r) => r.programId)?.programId;
        const program = firstProgramId
            ? await tx.loyaltyProgram.findUnique({ where: { id: firstProgramId }, select: { id: true, minAmount: true, pointsPer100k: true } })
            : await LoyaltyTransactionService.currentProgram(tx);

        const target = pointsForAmount(spent, program);
        const wanted = target - earned;
        if (wanted === 0) return;

        const applied = await LoyaltyTransactionService.applyPointsTx(tx, invoice.customerId, wanted, true);
        if (applied === 0) return;
        await tx.loyaltyTransaction.create({
            data: {
                customerId: invoice.customerId,
                bookingId: invoice.bookingId,
                programId: program?.id ?? firstProgramId ?? null,
                type: 'earn',
                points: applied,
                note:
                    applied > 0
                        ? `Tích điểm hóa đơn đã thanh toán (${Math.round(spent).toLocaleString('vi-VN')}đ)`
                        : `Thu hồi điểm (hóa đơn ${invoice.status === 'CANCELLED' ? 'đã hủy' : 'được hoàn tiền'})` +
                          (applied !== wanted ? `; còn thiếu ${applied - wanted} điểm do khách đã dùng` : '')
            }
        });
    }

    /** Customer.totalSpent = sum of their PAID invoices (whole bill, deposit part included). */
    static async syncTotalSpentTx(tx: Tx, customerId: string) {
        const agg = await tx.invoice.aggregate({
            where: { customerId, status: 'PAID' },
            _sum: { totalAmount: true, depositApplied: true }
        });
        const total = Math.round((agg?._sum?.totalAmount ?? 0) + (agg?._sum?.depositApplied ?? 0));
        const c = await tx.customer.findUnique({ where: { id: customerId }, select: { totalSpent: true } });
        if (c && c.totalSpent !== total) await tx.customer.update({ where: { id: customerId }, data: { totalSpent: total } });
    }

    // ===== Queries =====

    async findAll(query: LoyaltyTransactionQueryDto) {
        const page = Number(query.page) > 0 ? Number(query.page) : 1;
        const limit = Math.min(Number(query.limit) > 0 ? Number(query.limit) : 20, 100);
        const skip = (page - 1) * limit;

        const where: any = {};

        if (query.customerId) where.customerId = query.customerId;
        if (query.programId) where.programId = query.programId;
        if (query.bookingId) where.bookingId = query.bookingId;
        if (query.type) where.type = query.type;

        const [items, total] = await this.prisma.$transaction([
            this.prisma.loyaltyTransaction.findMany({
                where,
                skip,
                take: limit,
                orderBy: { createdAt: 'desc' },
                include: {
                    customer: {
                        select: { id: true, fullName: true, email: true }
                    },
                    program: true,
                    booking: {
                        select: { id: true, bookingCode: true }
                    }
                }
            }),
            this.prisma.loyaltyTransaction.count({ where })
        ]);

        return {
            items,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit)
        };
    }

    async findOne(id: string) {
        const item = await this.prisma.loyaltyTransaction.findUnique({
            where: { id },
            include: {
                customer: true,
                program: true,
                booking: true
            }
        });

        if (!item) {
            throw new NotFoundException('Loyalty transaction not found');
        }

        return item;
    }

    // ===== Manual entries (admin) =====

    /**
     * - earn:   (re)computes the points of a PAID booking of this customer, e.g. one paid before
     *           automatic earning existed. The amount comes from the program, never from the request,
     *           and a booking never earns twice.
     * - redeem: spends `points` for a booking of this customer that is not cancelled.
     * - adjust: signed correction.
     * Balance, ledger and tier change in one transaction; deductions cannot overdraw.
     */
    async create(dto: CreateLoyaltyTransactionDto, userId?: string) {
        const note = dto.note?.trim();
        if (!note) throw new BadRequestException('Bắt buộc nhập lý do');

        const item = await this.prisma.$transaction(async (tx) => {
            const customer = await tx.customer.findUnique({ where: { id: dto.customerId }, select: { id: true } });
            if (!customer) throw new NotFoundException('Customer not found');

            if (dto.programId) {
                const program = await tx.loyaltyProgram.findUnique({ where: { id: dto.programId }, select: { id: true } });
                if (!program) throw new BadRequestException('Loyalty program not found');
            }

            const booking = dto.bookingId
                ? await tx.booking.findUnique({ where: { id: dto.bookingId }, select: { id: true, customerId: true, status: true } })
                : null;
            if (dto.bookingId) {
                if (!booking) throw new BadRequestException('Booking not found');
                if (booking.customerId !== dto.customerId) throw new BadRequestException('Booking does not belong to this customer');
            }

            if (dto.type === 'earn') {
                if (!booking) throw new BadRequestException('Tích điểm phải gắn với một booking');
                const invoice = await tx.invoice.findUnique({ where: { bookingId: booking.id } });
                if (!invoice || invoice.status !== 'PAID') throw new BadRequestException('Chỉ tích điểm cho booking đã thanh toán đủ');
                const before = await tx.loyaltyTransaction.count({ where: { bookingId: booking.id, type: 'earn' } });
                const paid = (await tx.payment.aggregate({ where: { invoiceId: invoice.id, status: 'SUCCESS' }, _sum: { amount: true } }))._sum.amount ?? 0;
                await LoyaltyTransactionService.syncInvoicePointsTx(tx, invoice, paid);
                const created = await tx.loyaltyTransaction.findMany({
                    where: { bookingId: booking.id, type: 'earn' },
                    orderBy: { createdAt: 'desc' },
                    take: 1,
                    include: { customer: true, program: true, booking: true }
                });
                const after = await tx.loyaltyTransaction.count({ where: { bookingId: booking.id, type: 'earn' } });
                if (after === before) throw new BadRequestException('Booking này đã được tích đủ điểm (hoặc chưa có chương trình tích điểm)');
                return created[0];
            }

            if (!Number.isInteger(dto.points) || dto.points === 0) throw new BadRequestException('points must be a non-zero integer');
            let delta: number;
            if (dto.type === 'redeem') {
                if (dto.points! < 0) throw new BadRequestException('points must be positive');
                if (!booking) throw new BadRequestException('Đổi điểm phải gắn với một booking');
                if (booking.status === 'CANCELLED') throw new BadRequestException('Booking đã hủy');
                delta = -dto.points!;
            } else {
                delta = dto.points!;
            }

            await LoyaltyTransactionService.applyPointsTx(tx, dto.customerId, delta);

            return tx.loyaltyTransaction.create({
                data: {
                    customerId: dto.customerId,
                    programId: dto.programId,
                    bookingId: dto.bookingId,
                    type: dto.type,
                    points: delta,
                    note
                },
                include: { customer: true, program: true, booking: true }
            });
        });

        if (userId) {
            await this.audit.log(userId, 'CREATE', 'LoyaltyTransaction', item.id, {
                type: dto.type,
                points: item.points,
                customerId: dto.customerId,
                bookingId: dto.bookingId ?? null,
                note
            });
        }
        return item;
    }

    /**
     * Signed correction through the ledger (type `adjust`), with tier recomputed. Intended for every
     * other place that changes points (e.g. the customer screen's points endpoint), so balance and
     * ledger stay equal.
     */
    adjust(customerId: string, points: number, note: string, actorId?: string) {
        return this.create({ customerId, type: 'adjust', points, note }, actorId);
    }
}
