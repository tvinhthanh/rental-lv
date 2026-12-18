import { BadRequestException } from '@nestjs/common';
import { LoyaltyTransactionService, pointsForAmount } from '@/modules/loyalty-transaction/loyalty-transaction.service';
import { auditMock, createPrismaMock, PrismaMock } from '../helpers/prisma-mock';

/**
 * Stateful fake for the fields the loyalty code touches: one customer, the ledger, one program.
 * Points / tier / totalSpent are read back from it, so the tests check balance = ledger.
 */
function setup() {
    const prisma: PrismaMock = createPrismaMock();
    const customer = { id: 'c1', loyaltyPoints: 0, loyaltyTier: 'BASIC', totalSpent: 0 };
    const ledger: any[] = [];
    const program = { id: 'p1', minAmount: 500_000, pointsPer100k: 10 };

    prisma.customer.findUnique.mockImplementation(async () => ({ ...customer }));
    prisma.customer.update.mockImplementation(async ({ data }: any) => {
        if (data.loyaltyPoints?.increment !== undefined) customer.loyaltyPoints += data.loyaltyPoints.increment;
        if (data.loyaltyTier) customer.loyaltyTier = data.loyaltyTier;
        if (data.totalSpent !== undefined) customer.totalSpent = data.totalSpent;
        return { ...customer };
    });
    prisma.customer.updateMany.mockImplementation(async ({ where, data }: any) => {
        if (where.loyaltyPoints?.gte !== undefined && customer.loyaltyPoints < where.loyaltyPoints.gte) return { count: 0 };
        customer.loyaltyPoints += data.loyaltyPoints.increment;
        return { count: 1 };
    });
    prisma.loyaltyTransaction.findMany.mockImplementation(async ({ where }: any) =>
        ledger.filter((r) => r.bookingId === where.bookingId && r.type === where.type),
    );
    prisma.loyaltyTransaction.count.mockImplementation(async ({ where }: any) =>
        ledger.filter((r) => r.bookingId === where.bookingId && r.type === where.type).length,
    );
    prisma.loyaltyTransaction.create.mockImplementation(async ({ data }: any) => {
        const row = { id: `t${ledger.length + 1}`, ...data };
        ledger.push(row);
        return row;
    });
    prisma.loyaltyProgram.findFirst.mockResolvedValue(program);
    prisma.loyaltyProgram.findUnique.mockResolvedValue(program);
    prisma.invoice.aggregate.mockResolvedValue({ _sum: { totalAmount: 0, depositApplied: 0 } });

    const service = new LoyaltyTransactionService(prisma, auditMock());
    const balanceEqualsLedger = () => expect(customer.loyaltyPoints).toBe(ledger.reduce((s, r) => s + r.points, 0));
    return { prisma, customer, ledger, program, service, balanceEqualsLedger };
}

const invoice = (over: any = {}) => ({
    id: 'i1', bookingId: 'b1', customerId: 'c1', status: 'PAID', totalAmount: 2_350_000, depositApplied: 0, ...over,
});

describe('pointsForAmount', () => {
    const program = { id: 'p', minAmount: 500_000, pointsPer100k: 10 };
    it('floor(amount / 100k) × pointsPer100k', () => expect(pointsForAmount(2_350_000, program)).toBe(230));
    it('nothing below minAmount, without a program or with 0 points', () => {
        expect(pointsForAmount(499_999, program)).toBe(0);
        expect(pointsForAmount(1_000_000, null)).toBe(0);
        expect(pointsForAmount(1_000_000, { ...program, pointsPer100k: 0 })).toBe(0);
    });
});

describe('LoyaltyTransactionService.syncInvoicePointsTx (automatic earning)', () => {
    it('a PAID invoice earns points once, with tier recomputed; recalculating again adds nothing', async () => {
        const t = setup();
        await LoyaltyTransactionService.syncInvoicePointsTx(t.prisma, invoice(), 2_350_000);
        await LoyaltyTransactionService.syncInvoicePointsTx(t.prisma, invoice(), 2_350_000);
        expect(t.ledger).toHaveLength(1);
        expect(t.ledger[0]).toMatchObject({ type: 'earn', points: 230, bookingId: 'b1', programId: 'p1' });
        t.balanceEqualsLedger();
    });

    it('the deposit part of the bill counts too', async () => {
        const t = setup();
        await LoyaltyTransactionService.syncInvoicePointsTx(t.prisma, invoice({ totalAmount: 700_000, depositApplied: 300_000 }), 700_000);
        expect(t.customer.loyaltyPoints).toBe(100);
    });

    it('nothing before the invoice is paid', async () => {
        const t = setup();
        await LoyaltyTransactionService.syncInvoicePointsTx(t.prisma, invoice({ status: 'PARTIAL' }), 1_000_000);
        expect(t.ledger).toHaveLength(0);
    });

    it('a refund takes the points back (only what the customer still has), cancellation takes all', async () => {
        const t = setup();
        await LoyaltyTransactionService.syncInvoicePointsTx(t.prisma, invoice(), 2_350_000);
        t.prisma.payment.count.mockResolvedValue(1); // a negative (refund) payment exists
        await LoyaltyTransactionService.syncInvoicePointsTx(t.prisma, invoice({ status: 'PARTIAL' }), 1_000_000);
        expect(t.customer.loyaltyPoints).toBe(100);
        t.balanceEqualsLedger();

        t.customer.loyaltyPoints -= 60; // spent elsewhere (ledger row omitted on purpose)
        t.ledger.push({ bookingId: 'other', type: 'redeem', points: -60 });
        await LoyaltyTransactionService.syncInvoicePointsTx(t.prisma, invoice({ status: 'CANCELLED' }), 0);
        expect(t.customer.loyaltyPoints).toBe(0);
        expect(t.ledger.at(-1)).toMatchObject({ type: 'earn', points: -40 });
        t.balanceEqualsLedger();
    });

    it('a surcharge added after payment (PARTIAL, no refund) keeps the points; paying it tops them up', async () => {
        const t = setup();
        await LoyaltyTransactionService.syncInvoicePointsTx(t.prisma, invoice(), 2_350_000);
        t.prisma.payment.count.mockResolvedValue(0);
        await LoyaltyTransactionService.syncInvoicePointsTx(t.prisma, invoice({ status: 'PARTIAL', totalAmount: 2_850_000 }), 2_350_000);
        expect(t.customer.loyaltyPoints).toBe(230);
        await LoyaltyTransactionService.syncInvoicePointsTx(t.prisma, invoice({ totalAmount: 2_850_000 }), 2_850_000);
        expect(t.customer.loyaltyPoints).toBe(280);
        t.balanceEqualsLedger();
    });

    it('totalSpent follows the PAID invoices', async () => {
        const t = setup();
        t.prisma.invoice.aggregate.mockResolvedValue({ _sum: { totalAmount: 2_000_000, depositApplied: 350_000 } });
        await LoyaltyTransactionService.syncInvoicePointsTx(t.prisma, invoice(), 2_350_000);
        expect(t.customer.totalSpent).toBe(2_350_000);
    });

    it('tier changes in the same step as the balance', async () => {
        const t = setup();
        t.program.pointsPer100k = 300_000; // huge rate to cross the SILVER threshold
        await LoyaltyTransactionService.syncInvoicePointsTx(t.prisma, invoice(), 2_350_000);
        expect(t.customer.loyaltyTier).toBe('SILVER');
    });
});

describe('LoyaltyTransactionService.create (manual, admin)', () => {
    it('requires a reason', async () => {
        const t = setup();
        await expect(t.service.create({ customerId: 'c1', type: 'adjust', points: 5, note: '  ' } as any, 'admin')).rejects.toThrow(BadRequestException);
    });

    it('adjust goes through the ledger and recomputes the tier', async () => {
        const t = setup();
        await t.service.create({ customerId: 'c1', type: 'adjust', points: 6_000_000, note: 'bù điểm' }, 'admin');
        expect(t.customer).toMatchObject({ loyaltyPoints: 6_000_000, loyaltyTier: 'SILVER' });
        await t.service.create({ customerId: 'c1', type: 'adjust', points: -3_000_000, note: 'sửa sai' }, 'admin');
        expect(t.customer).toMatchObject({ loyaltyPoints: 3_000_000, loyaltyTier: 'BASIC' });
        t.balanceEqualsLedger();
    });

    it('a deduction cannot overdraw', async () => {
        const t = setup();
        await expect(t.service.create({ customerId: 'c1', type: 'adjust', points: -1, note: 'x' }, 'admin')).rejects.toThrow('Insufficient');
        expect(t.ledger).toHaveLength(0);
    });

    it('earn: only for a PAID booking of the customer, amount from the program, never twice', async () => {
        const t = setup();
        t.prisma.booking.findUnique.mockResolvedValue({ id: 'b1', customerId: 'c1', status: 'COMPLETED' });
        t.prisma.invoice.findUnique.mockResolvedValue(invoice());
        t.prisma.payment.aggregate.mockResolvedValue({ _sum: { amount: 2_350_000 } });

        await t.service.create({ customerId: 'c1', type: 'earn', bookingId: 'b1', points: 6_000_000, note: 'trước khi có tích điểm tự động' }, 'admin');
        expect(t.customer.loyaltyPoints).toBe(230); // requested 6,000,000 ignored
        await expect(
            t.service.create({ customerId: 'c1', type: 'earn', bookingId: 'b1', note: 'lần 2' }, 'admin'),
        ).rejects.toThrow(BadRequestException);
        expect(t.ledger).toHaveLength(1);
    });

    it('earn is refused for an unpaid / cancelled booking or a booking of another customer', async () => {
        const t = setup();
        t.prisma.booking.findUnique.mockResolvedValue({ id: 'b1', customerId: 'c1', status: 'CANCELLED' });
        t.prisma.invoice.findUnique.mockResolvedValue(invoice({ status: 'CANCELLED' }));
        await expect(t.service.create({ customerId: 'c1', type: 'earn', bookingId: 'b1', note: 'x' }, 'admin')).rejects.toThrow(BadRequestException);

        t.prisma.booking.findUnique.mockResolvedValue({ id: 'b1', customerId: 'someone-else', status: 'COMPLETED' });
        await expect(t.service.create({ customerId: 'c1', type: 'earn', bookingId: 'b1', note: 'x' }, 'admin')).rejects.toThrow('does not belong');
        expect(t.ledger).toHaveLength(0);
    });

    it('redeem needs a booking that is not cancelled', async () => {
        const t = setup();
        t.customer.loyaltyPoints = 100;
        await expect(t.service.create({ customerId: 'c1', type: 'redeem', points: 50, note: 'x' }, 'admin')).rejects.toThrow(BadRequestException);
        t.prisma.booking.findUnique.mockResolvedValue({ id: 'b1', customerId: 'c1', status: 'CONFIRMED' });
        await t.service.create({ customerId: 'c1', type: 'redeem', bookingId: 'b1', points: 50, note: 'đổi điểm' }, 'admin');
        expect(t.customer.loyaltyPoints).toBe(50);
        expect(t.ledger.at(-1)).toMatchObject({ type: 'redeem', points: -50 });
    });
});
