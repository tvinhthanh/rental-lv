import { BadRequestException } from '@nestjs/common';
import { PaymentGatewayService } from '@/modules/payment-gateway/payment-gateway.service';
import { createPrismaMock, PrismaMock } from '../helpers/prisma-mock';

jest.mock('@/modules/contact/contract-pdf', () => ({ DEFAULT_CONTRACT_TERMS: '', renderContractPdf: jest.fn() }));

const mockStripe = {
    paymentIntents: { create: jest.fn(), retrieve: jest.fn(), cancel: jest.fn() },
    refunds: { create: jest.fn() },
    webhooks: { constructEvent: jest.fn() },
};
jest.mock('stripe', () => ({ __esModule: true, default: jest.fn(() => mockStripe) }));

const config = (env: Record<string, string>) => ({ get: (k: string) => env[k] }) as any;

describe('PaymentGatewayService', () => {
    let prisma: PrismaMock;
    let billing: any;
    let service: PaymentGatewayService;
    let invoice: any;

    beforeEach(() => {
        jest.spyOn(console, 'warn').mockImplementation(() => undefined);
        prisma = createPrismaMock();
        billing = { paidAmount: jest.fn(async () => 200_000), recalcInvoiceTotals: jest.fn(async () => undefined) };
        service = new PaymentGatewayService(config({ STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec' }), prisma, billing);
        (service as any).logger = { warn: jest.fn(), error: jest.fn(), debug: jest.fn(), log: jest.fn() };
        invoice = { id: 'i1', bookingId: 'b1', customerId: 'c1', invoiceNo: 'INV-1', totalAmount: 1_000_000, status: 'PARTIAL' };
        prisma.invoice.findUnique.mockImplementation(async () => invoice);
        mockStripe.paymentIntents.create.mockResolvedValue({ id: 'pi_new', client_secret: 'secret' });
        mockStripe.paymentIntents.cancel.mockResolvedValue({});
        mockStripe.refunds.create.mockResolvedValue({ id: 're_1' });
    });

    describe('createPaymentIntent / retirePendingIntents', () => {
        it('charges the outstanding amount in VND and records a PENDING payment', async () => {
            const res = await service.createPaymentIntent('i1', undefined);
            expect(mockStripe.paymentIntents.create).toHaveBeenCalledWith(expect.objectContaining({ amount: 800_000, currency: 'vnd' }));
            expect(prisma.payment.create).toHaveBeenCalledWith({ data: expect.objectContaining({ amount: 800_000, referenceNo: 'pi_new', status: 'PENDING' }) });
            expect(res).toEqual({ clientSecret: 'secret', paymentIntentId: 'pi_new', amount: 800_000 });
        });

        it('cancels earlier unpaid intents at Stripe and marks them CANCELLED', async () => {
            prisma.payment.findMany.mockResolvedValue([{ id: 'p1', referenceNo: 'pi_1' }, { id: 'p2', referenceNo: 'pi_2' }]);
            mockStripe.paymentIntents.retrieve.mockImplementation(async (id: string) =>
                ({ id, status: id === 'pi_1' ? 'requires_payment_method' : 'canceled' }));
            await service.createPaymentIntent('i1', undefined);
            expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledTimes(1);
            expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_1');
            expect(prisma.payment.updateMany).toHaveBeenCalledWith({ where: { id: 'p1', status: 'PENDING' }, data: { status: 'CANCELLED' } });
            expect(prisma.payment.updateMany).toHaveBeenCalledWith({ where: { id: 'p2', status: 'PENDING' }, data: { status: 'CANCELLED' } });
            expect(mockStripe.paymentIntents.create).toHaveBeenCalled();
        });

        it('a failed Stripe cancel does not block the new intent', async () => {
            prisma.payment.findMany.mockResolvedValue([{ id: 'p1', referenceNo: 'pi_1' }]);
            mockStripe.paymentIntents.retrieve.mockResolvedValue({ id: 'pi_1', status: 'requires_payment_method' });
            mockStripe.paymentIntents.cancel.mockRejectedValue(new Error('boom'));
            await expect(service.createPaymentIntent('i1', undefined)).resolves.toBeDefined();
        });

        it.each(['succeeded', 'processing', 'requires_capture'])('an earlier intent that is %s blocks a new one', async (status) => {
            prisma.payment.findMany.mockResolvedValue([{ id: 'p1', referenceNo: 'pi_1' }]);
            mockStripe.paymentIntents.retrieve.mockResolvedValue({ id: 'pi_1', status });
            await expect(service.createPaymentIntent('i1', undefined)).rejects.toBeInstanceOf(BadRequestException);
            expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
        });

        it.each(['PAID', 'CANCELLED'])('refuses a %s invoice', async (status) => {
            invoice.status = status;
            await expect(service.createPaymentIntent('i1', undefined)).rejects.toBeInstanceOf(BadRequestException);
        });

        it('partial amount must be within the outstanding balance', async () => {
            await expect(service.createPaymentIntent('i1', 800_001)).rejects.toBeInstanceOf(BadRequestException);
            await expect(service.createPaymentIntent('i1', 0)).rejects.toBeInstanceOf(BadRequestException);
            await expect(service.createPaymentIntent('i1', 300_000)).resolves.toMatchObject({ amount: 300_000 });
        });

        it('nothing left to pay', async () => {
            billing.paidAmount.mockResolvedValue(1_000_000);
            await expect(service.createPaymentIntent('i1', undefined)).rejects.toThrow('Nothing left to pay');
        });

        it('refuses when Stripe is not configured', async () => {
            const s = new PaymentGatewayService(config({ STRIPE_SECRET_KEY: 'your-stripe-secret-key' }), prisma, billing);
            await expect(s.createPaymentIntent('i1', undefined)).rejects.toThrow('not configured');
        });
    });

    describe('payment_intent.succeeded webhook', () => {
        const succeed = (received: number, metadata: Record<string, string> = { kind: 'invoice', invoiceId: 'i1' }) =>
            service.handleWebhookEvent({
                type: 'payment_intent.succeeded',
                data: { object: { id: 'pi_9', amount_received: received, currency: 'vnd', metadata } },
            } as any);

        it('exact payment: SUCCESS recorded, totals recalculated, no refund', async () => {
            billing.paidAmount.mockResolvedValue(200_000);
            await succeed(800_000);
            expect(prisma.payment.updateMany).toHaveBeenCalledWith({
                where: { referenceNo: 'pi_9', status: { in: ['PENDING', 'CANCELLED'] } },
                data: expect.objectContaining({ status: 'SUCCESS', amount: 800_000 }),
            });
            expect(billing.recalcInvoiceTotals).toHaveBeenCalledWith('i1', prisma);
            expect(mockStripe.refunds.create).not.toHaveBeenCalled();
        });

        it('overpayment: the excess is refunded automatically', async () => {
            billing.paidAmount.mockResolvedValue(600_000);
            await succeed(600_000);
            expect(mockStripe.refunds.create).toHaveBeenCalledWith({ payment_intent: 'pi_9', amount: 200_000 });
        });

        it('payment on a cancelled invoice is refunded in full', async () => {
            invoice.status = 'CANCELLED';
            await succeed(500_000);
            expect(mockStripe.refunds.create).toHaveBeenCalledWith({ payment_intent: 'pi_9', amount: 500_000 });
        });

        it('duplicate webhook (no PENDING/CANCELLED row) is ignored', async () => {
            prisma.payment.updateMany.mockResolvedValue({ count: 0 });
            billing.paidAmount.mockResolvedValue(1_000_000);
            await succeed(800_000);
            expect(billing.recalcInvoiceTotals).not.toHaveBeenCalled();
            expect(mockStripe.refunds.create).not.toHaveBeenCalled();
        });

        it('a failed automatic refund is logged, not thrown', async () => {
            billing.paidAmount.mockResolvedValue(1_000_000);
            mockStripe.refunds.create.mockRejectedValue(new Error('stripe down'));
            await expect(succeed(100_000)).resolves.toBeUndefined();
            expect((service as any).logger.error).toHaveBeenCalled();
        });

        it('other kinds are routed to their handler', async () => {
            const handler = jest.fn(async () => undefined);
            service.onPaymentSucceeded('membership', handler);
            await succeed(299_000, { kind: 'membership', userId: 'u1' });
            expect(handler).toHaveBeenCalledWith({ metadata: { kind: 'membership', userId: 'u1' }, amount: 299_000, paymentIntentId: 'pi_9' });
            expect(prisma.payment.updateMany).not.toHaveBeenCalled();
        });
    });

    it('charge.refunded records each refund once as a negative payment', async () => {
        prisma.payment.findFirst.mockImplementation(async ({ where }: any) =>
            where.method === 'STRIPE' ? { invoiceId: 'i1' } : where.referenceNo === 're_old' ? { id: 'x' } : null);
        await service.handleWebhookEvent({
            type: 'charge.refunded',
            data: { object: { payment_intent: 'pi_9', refunds: { data: [
                { id: 're_old', status: 'succeeded', amount: 100, currency: 'vnd' },
                { id: 're_new', status: 'succeeded', amount: 200_000, currency: 'vnd' },
                { id: 're_pending', status: 'pending', amount: 5, currency: 'vnd' },
            ] } } },
        } as any);
        expect(prisma.payment.create).toHaveBeenCalledTimes(1);
        expect(prisma.payment.create).toHaveBeenCalledWith({ data: expect.objectContaining({ amount: -200_000, referenceNo: 're_new', method: 'STRIPE_REFUND' }) });
        expect(billing.recalcInvoiceTotals).toHaveBeenCalledWith('i1', prisma);
    });
});
