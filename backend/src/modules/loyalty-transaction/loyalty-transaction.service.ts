import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { CreateLoyaltyTransactionDto } from './dto/create-loyalty-transaction.dto';
import { LoyaltyTransactionQueryDto } from './dto/loyalty-transaction-query.dto';

@Injectable()
export class LoyaltyTransactionService {
    constructor(
        private prisma: PrismaService,
        private audit: AuditLogService
    ) { }

    async findAll(query: LoyaltyTransactionQueryDto) {
        const page = Number(query.page) > 0 ? Number(query.page) : 1;
        const limit = Number(query.limit) > 0 ? Number(query.limit) : 20;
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

    /**
     * Ledger row and balance change in one transaction. Redeeming only succeeds while the balance
     * still covers it (conditional update), so two concurrent redemptions cannot overdraw.
     */
    async create(dto: CreateLoyaltyTransactionDto, userId?: string) {
        const delta = dto.type === 'redeem' ? -dto.points : dto.points;

        const item = await this.prisma.$transaction(async (tx) => {
            const customer = await tx.customer.findUnique({ where: { id: dto.customerId }, select: { id: true } });
            if (!customer) throw new NotFoundException('Customer not found');

            const { count } = await tx.customer.updateMany({
                where: { id: dto.customerId, ...(delta < 0 && { loyaltyPoints: { gte: dto.points } }) },
                data: { loyaltyPoints: { increment: delta } }
            });
            if (count !== 1) throw new BadRequestException('Insufficient loyalty points');

            return tx.loyaltyTransaction.create({
                data: {
                    customerId: dto.customerId,
                    programId: dto.programId,
                    bookingId: dto.bookingId,
                    type: dto.type,
                    points: delta,
                    note: dto.note
                },
                include: { customer: true, program: true, booking: true }
            });
        });

        if (userId) {
            await this.audit.log(userId, 'CREATE', 'LoyaltyTransaction', item.id, { type: dto.type, points: dto.points });
        }
        return item;
    }
}
