import { BadRequestException } from '@nestjs/common';
import { BillingService } from '@/modules/billing/billing.service';
import { createPrismaMock, PrismaMock } from '../helpers/prisma-mock';

jest.mock('@/modules/contact/contract-pdf', () => ({ DEFAULT_CONTRACT_TERMS: '', renderContractPdf: jest.fn() }));

describe('BillingService', () => {
    let prisma: PrismaMock;
    let service: BillingService;
    let invoice: any;

    const setPaid = (n: number) => prisma.payment.aggregate.mockResolvedValue({ _sum: { amount: n } });
    const setSurcharges = (n: number) => prisma.surcharge.aggregate.mockResolvedValue({ _sum: { amount: n } });

    beforeEach(() => {
        prisma = createPrismaMock();
        service = new BillingService(prisma);
        // taxable = 1,000,000 − 100,000 + 50,000 = 950,000; VAT 10% = 95,000; minus deposit 300,000 → 745,000
        invoice = { id: 'i1', invoiceNo: 'INV-1', bookingId: 'b1', subtotal: 1_000_000, discountTotal: 100_000, vatPercent: 10, depositApplied: 300_000, status: 'UNPAID' };
        prisma.invoice.findUnique.mockImplementation(async () => invoice);
        prisma.invoice.update.mockImplementation(async ({ data }: any) => ({ ...invoice, ...data }));
        setSurcharges(50_000);
        setPaid(0);
    });

    describe('recalcInvoiceTotals', () => {
        it('subtracts the applied deposit from the total', async () => {
            const res = await service.recalcInvoiceTotals('i1');
            expect(prisma.invoice.update).toHaveBeenCalledWith({
                where: { id: 'i1' }, data: { surchargeTotal: 50_000, vatAmount: 95_000, totalAmount: 745_000, status: 'UNPAID' },
            });
            expect(res.totalAmount).toBe(745_000);
        });

        it('PARTIAL when something is paid', async () => {
            setPaid(100_000);
            await expect(service.recalcInvoiceTotals('i1')).resolves.toMatchObject({ status: 'PARTIAL' });
            expect(prisma.booking.updateMany).not.toHaveBeenCalled();
        });

        it('PAID before the car is back does not complete the booking', async () => {
            setPaid(745_000);
            prisma.returnReport.findUnique.mockResolvedValue(null);
            await expect(service.recalcInvoiceTotals('i1')).resolves.toMatchObject({ status: 'PAID' });
            expect(prisma.booking.updateMany).not.toHaveBeenCalled();
            expect(prisma.contract.update).not.toHaveBeenCalled();
        });

        it('PAID with a return report completes the booking and its signed contract', async () => {
            setPaid(745_000);
            prisma.returnReport.findUnique.mockResolvedValue({ id: 'r1' });
            prisma.contract.findUnique.mockResolvedValue({ id: 'k1', status: 'SIGNED' });
            await service.recalcInvoiceTotals('i1');
            expect(prisma.booking.updateMany).toHaveBeenCalledWith({
                where: { id: 'b1', status: { notIn: ['COMPLETED', 'CANCELLED'] } }, data: { status: 'COMPLETED' },
            });
            expect(prisma.contract.update).toHaveBeenCalledWith({ where: { id: 'k1' }, data: { status: 'COMPLETED' } });
        });

        it('a deposit covering everything makes the invoice PAID with no payment', async () => {
            invoice.depositApplied = 1_045_000;
            await expect(service.recalcInvoiceTotals('i1')).resolves.toMatchObject({ totalAmount: 0, status: 'PAID' });
        });

        it('a CANCELLED invoice stays CANCELLED and never completes the booking', async () => {
            invoice.status = 'CANCELLED';
            setPaid(1_000_000);
            prisma.returnReport.findUnique.mockResolvedValue({ id: 'r1' });
            await expect(service.recalcInvoiceTotals('i1')).resolves.toMatchObject({ status: 'CANCELLED' });
            expect(prisma.booking.updateMany).not.toHaveBeenCalled();
        });
    });

    describe('applyDepositTx', () => {
        let deposit: any;
        beforeEach(() => {
            invoice.depositApplied = 0;
            deposit = { id: 'd1', totalAmount: 500_000, usedAmount: 0, refundedAmount: 0 };
            prisma.deposit.findUnique.mockResolvedValue(deposit);
        });

        it('moves money from the deposit to the invoice', async () => {
            await service.applyDepositTx(prisma, 'i1', 300_000);
            expect(prisma.deposit.updateMany).toHaveBeenCalledWith({
                where: { id: 'd1', usedAmount: 0, refundedAmount: 0 }, data: { usedAmount: 300_000 },
            });
            expect(prisma.invoice.update).toHaveBeenCalledWith({ where: { id: 'i1' }, data: { depositApplied: 300_000 } });
        });

        it('caps at the amount due', async () => {
            deposit.totalAmount = 5_000_000;
            await service.applyDepositTx(prisma, 'i1', 5_000_000);
            expect(prisma.invoice.update).toHaveBeenCalledWith({ where: { id: 'i1' }, data: { depositApplied: 1_045_000 } });
        });

        it('refuses more than the deposit balance', async () => {
            deposit.refundedAmount = 400_000;
            await expect(service.applyDepositTx(prisma, 'i1', 200_000)).rejects.toThrow('Deposit balance is only 100000');
        });

        it('requires a deposit', async () => {
            prisma.deposit.findUnique.mockResolvedValue(null);
            await expect(service.applyDepositTx(prisma, 'i1', 1)).rejects.toBeInstanceOf(BadRequestException);
        });
    });

    describe('createInvoiceForBooking', () => {
        it('subtotal = baseAmount, discount counted once', async () => {
            prisma.booking.findUnique.mockResolvedValue({ id: 'b1', customerId: 'c1', status: 'ONGOING', baseAmount: 1_000_000, discountAmount: 100_000, invoice: null });
            prisma.invoice.create.mockImplementation(async ({ data }: any) => data);
            await expect(service.createInvoiceForBooking(prisma, 'b1')).resolves.toMatchObject({
                subtotal: 1_000_000, discountTotal: 100_000, totalAmount: 900_000, status: 'UNPAID',
            });
        });

        it('refuses a cancelled booking or a second invoice', async () => {
            prisma.booking.findUnique.mockResolvedValue({ status: 'CANCELLED', invoice: null });
            await expect(service.createInvoiceForBooking(prisma, 'b1')).rejects.toBeInstanceOf(BadRequestException);
            prisma.booking.findUnique.mockResolvedValue({ status: 'ONGOING', invoice: { id: 'i1' } });
            await expect(service.createInvoiceForBooking(prisma, 'b1')).rejects.toBeInstanceOf(BadRequestException);
        });
    });

    describe('createPayment', () => {
        it('refuses overpayment and closed invoices', async () => {
            invoice.totalAmount = 745_000;
            setPaid(700_000);
            await expect(service.createPayment({ invoiceId: 'i1', amount: 45_001, method: 'CASH' } as any)).rejects.toThrow('outstanding');
            invoice.status = 'PAID';
            await expect(service.createPayment({ invoiceId: 'i1', amount: 1, method: 'CASH' } as any)).rejects.toBeInstanceOf(BadRequestException);
        });
    });
});
