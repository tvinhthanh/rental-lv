import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { BillingService } from '../billing/billing.service';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { CreateDepositDto } from './dto/create-deposit.dto';
import { CreateDepositDetailDto } from './dto/create-deposit-detail.dto';
import { RefundDepositDto } from './dto/refund-deposit.dto';
import { ApplySurchargeDto } from './dto/apply-surcharge.dto';

@Injectable()
export class DepositService {
    constructor(
        private prisma: PrismaService,
        private audit: AuditLogService,
        private billing: BillingService
    ) { }

    async findByBooking(bookingId: string) {
        return this.prisma.deposit.findUnique({
            where: { bookingId },
            include: {
                items: true,
                booking: {
                    include: {
                        customer: true,
                        vehicle: {
                            include: {
                                category: true,
                                branch: true
                            }
                        },
                        branch: true
                    }
                },
                customer: true
            }
        });
    }

    /** One deposit per booking; the customer comes from the booking, not from the request. */
    async create(dto: CreateDepositDto, actorId?: string) {
        const booking = await this.prisma.booking.findUnique({ where: { id: dto.bookingId } });
        if (!booking) throw new NotFoundException('Booking not found');
        if (booking.status === 'CANCELLED' || booking.status === 'COMPLETED') {
            throw new BadRequestException(`Booking is ${booking.status}`);
        }

        // The unique index on bookingId rejects a concurrent duplicate (mapped to 409).
        const deposit = await this.prisma.deposit.create({
            data: {
                bookingId: dto.bookingId,
                customerId: booking.customerId,
                totalAmount: Math.round(dto.totalAmount),
                usedAmount: 0,
                refundedAmount: 0,
                paymentMethod: dto.paymentMethod,
                status: dto.status ?? 'HELD',
                notes: dto.notes
            }
        });

        await this.audit.log(actorId ?? null, 'CREATE', 'Deposit', deposit.id, deposit);
        return deposit;
    }

    async addDetail(dto: CreateDepositDetailDto, actorId?: string) {
        const deposit = await this.prisma.deposit.findUnique({
            where: { id: dto.depositId }
        });
        if (!deposit) throw new NotFoundException('Deposit not found');

        const detail = await this.prisma.depositDetail.create({
            data: {
                depositId: dto.depositId,
                itemType: dto.itemType,
                itemName: dto.itemName,
                identifier: dto.identifier,
                amount: dto.amount,
                condition: dto.condition,
                photoUrls: dto.photoUrls ?? [],
                notes: dto.notes
            }
        });

        await this.audit.log(actorId ?? null, 'CREATE_DETAIL', 'Deposit', deposit.id, detail);
        return detail;
    }

    async listDetails(depositId: string) {
        return this.prisma.depositDetail.findMany({
            where: { depositId },
            orderBy: { createdAt: 'desc' }
        });
    }

    /**
     * Refund part of the remaining deposit. The update only matches if the deposit is unchanged
     * since we read it, so two concurrent refunds cannot both pass the balance check.
     *
     * Only once the car is back (return report exists) or the booking is closed (COMPLETED /
     * CANCELLED): while the car is still out the deposit must stay to cover return surcharges.
     * A cancelled booking's deposit is PENDING_REFUND; refunding the whole balance moves it to REFUNDED.
     */
    async refund(id: string, dto: RefundDepositDto, actorId?: string) {
        const amount = Math.round(dto.amount);
        const updated = await this.prisma.$transaction(async (tx) => {
            const deposit = await tx.deposit.findUnique({ where: { id } });
            if (!deposit) throw new NotFoundException('Deposit not found');

            const booking = await tx.booking.findUnique({
                where: { id: deposit.bookingId },
                select: { status: true, returnReport: { select: { id: true } } },
            });
            const closed = booking?.status === 'COMPLETED' || booking?.status === 'CANCELLED';
            if (!closed && !booking?.returnReport) {
                throw new BadRequestException('Xe chưa được trả: chỉ hoàn cọc sau khi lập biên bản trả xe hoặc khi đơn đã hoàn tất / đã hủy');
            }

            const remaining = deposit.totalAmount - deposit.usedAmount - deposit.refundedAmount;
            if (amount > remaining) throw new BadRequestException(`Refund exceeds remaining deposit (${remaining})`);

            const refundedAmount = deposit.refundedAmount + amount;
            const { count } = await tx.deposit.updateMany({
                where: { id, usedAmount: deposit.usedAmount, refundedAmount: deposit.refundedAmount },
                data: {
                    refundedAmount,
                    status: deposit.usedAmount + refundedAmount >= deposit.totalAmount ? 'REFUNDED' : deposit.status
                }
            });
            if (count !== 1) throw new ConflictException('Deposit was modified concurrently, please retry');

            await tx.depositDetail.create({
                data: { depositId: id, itemType: 'REFUND', amount: -amount, notes: dto.note ?? 'Refund to customer' }
            });
            return tx.deposit.findUnique({ where: { id } });
        });

        await this.audit.log(actorId ?? null, 'REFUND', 'Deposit', id, { amount, after: updated });
        return updated;
    }

    /**
     * Pay a surcharge of this booking's invoice from the deposit. Goes through the invoice's
     * depositApplied so the invoice total drops by the same amount the deposit is used —
     * previously the deposit was used but the customer was still charged in full.
     */
    async applySurcharge(id: string, dto: ApplySurchargeDto, actorId?: string) {
        const amount = Math.round(dto.amount);
        const updated = await this.prisma.$transaction(async (tx) => {
            const deposit = await tx.deposit.findUnique({ where: { id } });
            if (!deposit) throw new NotFoundException('Deposit not found');

            const surcharge = await tx.surcharge.findUnique({ where: { id: dto.surchargeId }, include: { invoice: true } });
            if (!surcharge || surcharge.invoice.bookingId !== deposit.bookingId) {
                throw new BadRequestException('Surcharge does not belong to this booking');
            }
            if (amount > surcharge.amount) throw new BadRequestException('Amount exceeds the surcharge');

            await this.billing.applyDepositTx(tx, surcharge.invoiceId, surcharge.invoice.depositApplied + amount);
            await this.billing.recalcInvoiceTotals(surcharge.invoiceId, tx);
            return tx.deposit.findUnique({ where: { id } });
        });

        await this.audit.log(actorId ?? null, 'APPLY_SURCHARGE', 'Deposit', id, { surchargeId: dto.surchargeId, amount, after: updated });
        return updated;
    }

    async findByBranch(branchId: string) {
        const items = await this.prisma.deposit.findMany({
            where: { booking: { branchId } },
            include: {
                booking: { include: { customer: true, vehicle: { include: { category: true, branch: true } }, branch: true } },
                customer: true,
                items: true
            },
            orderBy: { createdAt: 'desc' }
        });
        return { items, total: items.length };
    }
}
