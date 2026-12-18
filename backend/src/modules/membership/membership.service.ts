import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '@/prisma/prisma.service';
import { AccessService, AuthUser, isStaff } from '@/common/access/access';
import { AuditLogService } from '../audit-log/audit-log.service';
import { PaymentGatewayService } from '../payment-gateway/payment-gateway.service';
import { CheckoutMembershipDto, MembershipOrderQueryDto } from './dto';
import {
    MEMBERSHIP_PERIODS,
    MEMBERSHIP_PLANS,
    TIER_RANK,
    addMonths,
    isMembershipActive,
    isPaidTier,
    memberDiscountPercent,
    planAfterPurchase,
    type PaidTier,
} from './membership.plans';

type Tx = Prisma.TransactionClient;
const EXPIRY_SWEEP_MS = 60 * 60 * 1000;

/**
 * Paid membership: the customer buys a plan (PREMIUM/VIP) for N months.
 * An order is created PENDING and only activates the plan once paid —
 * by the Stripe webhook (card) or by staff confirming a counter payment (cash).
 */
@Injectable()
export class MembershipService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(MembershipService.name);
    private timer?: NodeJS.Timeout;

    constructor(
        private prisma: PrismaService,
        private access: AccessService,
        private audit: AuditLogService,
        private payments: PaymentGatewayService,
    ) { }

    onModuleInit() {
        // Card payments activate through the shared Stripe webhook.
        this.payments.onPaymentSucceeded('membership', async ({ metadata, amount, paymentIntentId }) => {
            if (metadata.orderId) await this.fulfil(metadata.orderId, amount, paymentIntentId);
        });
        void this.expireLapsed();
        this.timer = setInterval(() => void this.expireLapsed(), EXPIRY_SWEEP_MS);
    }

    onModuleDestroy() {
        if (this.timer) clearInterval(this.timer);
    }

    plans() {
        return { plans: Object.values(MEMBERSHIP_PLANS), periods: MEMBERSHIP_PERIODS };
    }

    async me(user: AuthUser) {
        const customer = await this.prisma.customer.findFirst({ where: { userId: user.id } });
        if (!customer) throw new NotFoundException('No customer profile for this account');
        const pendingOrders = await this.prisma.membershipOrder.findMany({
            where: { customerId: customer.id, status: 'PENDING' },
            orderBy: { createdAt: 'desc' },
        });
        const active = isMembershipActive(customer);
        return {
            tier: active ? customer.membershipTier : 'BASIC',
            expiresAt: active ? customer.membershipExpiresAt : null,
            active,
            discountPercent: memberDiscountPercent(customer),
            loyaltyTier: customer.loyaltyTier,
            loyaltyPoints: customer.loyaltyPoints,
            pendingOrders,
        };
    }

    /** Creates a PENDING order priced on the server; for card payments also a Stripe PaymentIntent. */
    async checkout(user: AuthUser, dto: CheckoutMembershipDto) {
        const customerId = isStaff(user) && dto.customerId ? dto.customerId : await this.access.scopeCustomerId(user);
        const customer = await this.prisma.customer.findUnique({ where: { id: customerId! } });
        if (!customer) throw new NotFoundException('Customer not found');

        if (isMembershipActive(customer) && TIER_RANK[dto.tier] < TIER_RANK[customer.membershipTier]) {
            throw new BadRequestException(`Đang dùng gói ${customer.membershipTier} còn hạn, không thể mua gói thấp hơn`);
        }
        if (dto.method === 'STRIPE' && !this.payments.isConfigured()) {
            throw new BadRequestException('Thanh toán thẻ chưa được cấu hình, vui lòng chọn thanh toán tại quầy');
        }

        const plan = MEMBERSHIP_PLANS[dto.tier];
        const amount = plan.monthlyPrice * dto.months;

        // Abandoned card checkouts (the user reopened the payment form) are superseded.
        if (dto.method === 'STRIPE') await this.cancelPendingCardOrders(customer.id);
        else {
            const open = await this.prisma.membershipOrder.count({ where: { customerId: customer.id, status: 'PENDING', method: 'CASH' } });
            if (open) throw new BadRequestException('Bạn đã có một đơn chờ thanh toán tại quầy. Huỷ đơn đó trước khi tạo đơn mới.');
        }

        const order = await this.prisma.membershipOrder.create({
            data: {
                orderNo: 'MEM-' + randomBytes(4).toString('hex').toUpperCase(),
                customerId: customer.id,
                tier: dto.tier,
                months: dto.months,
                amount,
                method: dto.method,
                status: 'PENDING',
                createdBy: user.id,
            },
        });
        await this.audit.log(user.id, 'CREATE', 'MembershipOrder', order.id, { tier: dto.tier, months: dto.months, amount, method: dto.method });

        if (dto.method === 'CASH') return { order };

        const intent = await this.payments.createIntent({
            amount,
            description: `${plan.name} ${dto.months} tháng (${order.orderNo})`,
            metadata: { kind: 'membership', orderId: order.id, customerId: customer.id, orderNo: order.orderNo },
        });
        const updated = await this.prisma.membershipOrder.update({ where: { id: order.id }, data: { paymentIntentId: intent.id } });
        return { order: updated, clientSecret: intent.client_secret, paymentIntentId: intent.id };
    }

    /** Staff confirms the customer paid at the counter. */
    async confirmCash(orderId: string, staff: AuthUser) {
        const order = await this.prisma.membershipOrder.findUnique({ where: { id: orderId } });
        if (!order) throw new NotFoundException('Order not found');
        if (order.method !== 'CASH') throw new BadRequestException('Card orders are activated by the payment provider');
        if (order.status !== 'PENDING') throw new BadRequestException(`Order is ${order.status}`);
        const result = await this.fulfil(orderId, order.amount, null, staff.id);
        await this.audit.log(staff.id, 'CONFIRM_PAYMENT', 'MembershipOrder', orderId, { amount: order.amount });
        return result;
    }

    async cancel(orderId: string, user: AuthUser) {
        const order = await this.prisma.membershipOrder.findUnique({ where: { id: orderId } });
        if (!order) throw new NotFoundException('Order not found');
        await this.access.assertOwnsCustomer(user, order.customerId);

        const { count } = await this.prisma.membershipOrder.updateMany({
            where: { id: orderId, status: 'PENDING' },
            data: { status: 'CANCELLED' },
        });
        if (count !== 1) throw new BadRequestException('Only pending orders can be cancelled');
        if (order.paymentIntentId) await this.payments.cancelIntent(order.paymentIntentId);
        await this.audit.log(user.id, 'CANCEL', 'MembershipOrder', orderId);
        return { message: 'Order cancelled' };
    }

    async orders(user: AuthUser, query: MembershipOrderQueryDto) {
        const page = Number(query.page) || 1;
        const limit = Math.min(Number(query.limit) || 20, 100);
        const where: Prisma.MembershipOrderWhereInput = {};
        if (query.status) where.status = query.status;
        const customerId = await this.access.scopeCustomerId(user, query.customerId);
        if (customerId) where.customerId = customerId;

        const [items, total] = await this.prisma.$transaction([
            this.prisma.membershipOrder.findMany({
                where,
                skip: (page - 1) * limit,
                take: limit,
                orderBy: { createdAt: 'desc' },
                include: { customer: { select: { id: true, fullName: true, phone: true, email: true } } },
            }),
            this.prisma.membershipOrder.count({ where }),
        ]);
        return { items, total, page, limit };
    }

    /**
     * Marks the order paid and extends the customer's plan, in one transaction.
     * Idempotent (a webhook delivered twice activates once). The resulting plan comes from
     * planAfterPurchase (no paid time is lost). Both steps write the customer document,
     * so two orders activating at once cannot both read the same old expiry.
     */
    async fulfil(orderId: string, paidAmount: number, paymentIntentId: string | null, actorId?: string) {
        return this.prisma.$transaction(async (tx: Tx) => {
            const order = await tx.membershipOrder.findUnique({ where: { id: orderId } });
            if (!order) throw new NotFoundException('Order not found');
            if (order.status === 'PAID') return order;
            if (paidAmount < order.amount) {
                this.logger.error(`Order ${order.orderNo}: paid ${paidAmount} < ${order.amount}, not activated`);
                throw new BadRequestException('Paid amount is less than the order amount');
            }

            const customer = await tx.customer.findUnique({ where: { id: order.customerId } });
            if (!customer) throw new NotFoundException('Customer not found');
            const now = new Date();
            // Upgrades keep the value of the unused old plan; a lower plan confirmed late never
            // downgrades a higher one that is running (see planAfterPurchase).
            const plan = planAfterPurchase(customer, order.tier as PaidTier, order.months, now);
            const { startsAt, expiresAt } = plan;

            // A card order cancelled after the customer still paid is honoured: the money was taken.
            const { count } = await tx.membershipOrder.updateMany({
                where: { id: orderId, status: { not: 'PAID' } },
                data: { status: 'PAID', paidAt: now, startsAt, expiresAt, ...(paymentIntentId && { paymentIntentId }) },
            });
            if (count !== 1) return tx.membershipOrder.findUnique({ where: { id: orderId } });

            await tx.customer.update({
                where: { id: customer.id },
                data: { membershipTier: plan.tier, membershipExpiresAt: expiresAt },
            });
            if (customer.userId) {
                await tx.notification.create({
                    data: {
                        userId: customer.userId,
                        title: 'Kích hoạt gói thành viên',
                        message: plan.tier === order.tier
                            ? `Gói ${plan.tier} đã được kích hoạt đến ${expiresAt.toLocaleDateString('vi-VN')}.`
                            : `Gói ${plan.tier} đang dùng được cộng thêm thời gian quy đổi từ đơn ${order.tier}, nay đến ${expiresAt.toLocaleDateString('vi-VN')}.`,
                        status: 'UNREAD',
                    },
                });
            }
            await tx.auditLog.create({
                data: {
                    userId: actorId ?? null,
                    action: 'ACTIVATE',
                    module: 'Membership',
                    entityId: customer.id,
                    entityType: 'Customer',
                    metadata: { orderId, orderTier: order.tier, tier: plan.tier, previousTier: customer.membershipTier, previousExpiresAt: customer.membershipExpiresAt, startsAt, expiresAt } as any,
                },
            });
            return tx.membershipOrder.findUnique({ where: { id: orderId } });
        });
    }

    private async cancelPendingCardOrders(customerId: string) {
        const stale = await this.prisma.membershipOrder.findMany({ where: { customerId, status: 'PENDING', method: 'STRIPE' } });
        for (const o of stale) {
            const { count } = await this.prisma.membershipOrder.updateMany({ where: { id: o.id, status: 'PENDING' }, data: { status: 'CANCELLED' } });
            if (count && o.paymentIntentId) await this.payments.cancelIntent(o.paymentIntentId);
        }
    }

    /** Plans past their end date fall back to BASIC (the discount already stops at expiry). */
    async expireLapsed() {
        try {
            const { count } = await this.prisma.customer.updateMany({
                where: { membershipTier: { in: Object.keys(MEMBERSHIP_PLANS) }, membershipExpiresAt: { lte: new Date() } },
                data: { membershipTier: 'BASIC', membershipExpiresAt: null },
            });
            if (count) this.logger.log(`Expired ${count} membership(s)`);
        } catch (err: any) {
            this.logger.warn(`Membership expiry sweep failed: ${err?.message ?? err}`);
        }
    }

    /** Staff override (e.g. compensation): set a plan for N months, or BASIC to remove it. */
    async setByStaff(customerId: string, tier: string, months: number | undefined, actorId: string) {
        tier = (tier || '').toUpperCase();
        if (tier !== 'BASIC' && !isPaidTier(tier)) throw new BadRequestException('membershipTier must be BASIC, PREMIUM or VIP');
        const m = Number(months) || 1;
        if (tier !== 'BASIC' && !(m >= 1 && m <= 24)) throw new BadRequestException('months must be 1-24');
        const before = await this.prisma.customer.findUnique({ where: { id: customerId }, select: { membershipTier: true, membershipExpiresAt: true } });
        if (!before) throw new NotFoundException('Customer not found');
        const updated = await this.prisma.customer.update({
            where: { id: customerId },
            data: tier === 'BASIC'
                ? { membershipTier: 'BASIC', membershipExpiresAt: null }
                : { membershipTier: tier, membershipExpiresAt: addMonths(new Date(), m) },
        });
        await this.audit.log(actorId, 'MEMBERSHIP_OVERRIDE', 'Customer', customerId, { before, after: { tier, months: m } });
        return updated;
    }
}
