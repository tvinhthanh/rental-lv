import { BadRequestException } from '@nestjs/common';
import { ReturnReportService } from '@/modules/return-report/return-report.service';
import { auditMock, createPrismaMock, freezeTime, oid, PrismaMock } from '../helpers/prisma-mock';

jest.mock('@/modules/contact/contract-pdf', () => ({ DEFAULT_CONTRACT_TERMS: '', renderContractPdf: jest.fn() }));

const NOW = '2026-12-16T03:00:00.000Z';
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const BRANCH_A = oid(0xa);
const BRANCH_B = oid(0xb);
const ago = (ms: number) => new Date(Date.parse(NOW) - ms);

describe('ReturnReportService.create', () => {
    let prisma: PrismaMock;
    let billing: any;
    let service: ReturnReportService;
    let booking: any;

    beforeEach(() => {
        freezeTime(NOW);
        prisma = createPrismaMock();
        billing = {
            createInvoiceForBooking: jest.fn(async () => ({ id: 'inv1', depositApplied: 0 })),
            applyDepositTx: jest.fn(async () => undefined),
            recalcInvoiceTotals: jest.fn(async () => undefined),
        };
        service = new ReturnReportService(prisma, auditMock(), billing);
        booking = {
            id: 'b1', status: 'ONGOING', vehicleId: 'v1', returnBranchId: null, returnDate: ago(10 * MIN),
            invoice: null, contract: { id: 'k1' }, deposit: { id: 'd1' },
            handover: { fuelLevelStart: 100, odoStart: 1000 },
            vehicle: { branchId: BRANCH_A, mileage: 1000, overridePriceEnabled: false, overrideDailyRate: null, priceList: { dailyRate: 800_000 } },
        };
        prisma.booking.findUnique.mockImplementation(async () => booking);
        prisma.returnReport.findUnique.mockResolvedValue(null);
        prisma.invoice.findUnique.mockResolvedValue({ id: 'inv1', depositApplied: 0 });
        prisma.deposit.findUnique.mockResolvedValue({ totalAmount: 500_000, usedAmount: 100_000, refundedAmount: 0 });
    });

    afterEach(() => jest.useRealTimers());

    const lateFee = () => {
        const call = prisma.surcharge.createMany.mock.calls[0];
        return call?.[0].data.find((s: any) => s.surchargeType === 'LATE_RETURN');
    };

    it.each(['CONFIRMED', 'CONTRACTED', 'COMPLETED'])('requires an ONGOING booking (%s refused)', async (status) => {
        booking.status = status;
        await expect(service.create({ bookingId: 'b1' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('requires a handover', async () => {
        booking.handover = null;
        await expect(service.create({ bookingId: 'b1' })).rejects.toThrow('Handover');
    });

    it('no late fee within the 1 h grace', async () => {
        booking.returnDate = ago(59 * MIN);
        await service.create({ bookingId: 'b1' });
        expect(lateFee()).toBeUndefined();
    });

    it('61 min late → 1 day × daily rate', async () => {
        booking.returnDate = ago(61 * MIN);
        await service.create({ bookingId: 'b1' });
        expect(lateFee()).toMatchObject({ amount: 800_000, invoiceId: 'inv1', status: 'ACTIVE' });
    });

    it('25 h late → 2 days (rounded up)', async () => {
        booking.returnDate = ago(25 * HOUR);
        await service.create({ bookingId: 'b1' });
        expect(lateFee().amount).toBe(1_600_000);
    });

    it('uses the vehicle override rate', async () => {
        booking.returnDate = ago(2 * HOUR);
        booking.vehicle.overridePriceEnabled = true;
        booking.vehicle.overrideDailyRate = 1_000_000;
        await service.create({ bookingId: 'b1' });
        expect(lateFee().amount).toBe(1_000_000);
    });

    it('grace period comes from lateReturnGraceHours', async () => {
        prisma.systemConfig.findUnique.mockResolvedValue({ value: '3' });
        booking.returnDate = ago(2 * HOUR);
        await service.create({ bookingId: 'b1' });
        expect(lateFee()).toBeUndefined();
    });

    it('an invalid grace setting falls back to 1 h', async () => {
        prisma.systemConfig.findUnique.mockResolvedValue({ value: 'abc' });
        booking.returnDate = ago(2 * HOUR);
        await service.create({ bookingId: 'b1' });
        expect(lateFee().amount).toBe(800_000);
    });

    it('re-submitting keeps the time of the first report', async () => {
        booking.returnDate = ago(DAY);
        prisma.returnReport.findUnique.mockResolvedValue({ id: 'r1', createdAt: ago(DAY - 30 * MIN) });
        await service.create({ bookingId: 'b1' });
        expect(prisma.returnReport.update).toHaveBeenCalled();
        expect(lateFee()).toBeUndefined();
    });

    it('replaces earlier return + late surcharges', async () => {
        await service.create({ bookingId: 'b1' });
        const types = prisma.surcharge.deleteMany.mock.calls[0][0].where.surchargeType.in;
        expect(types).toEqual(expect.arrayContaining(['FUEL_SHORTAGE', 'OVER_MILEAGE', 'DAMAGE', 'OTHER', 'LATE_RETURN']));
    });

    it('moves the car to the return branch and updates mileage', async () => {
        prisma.branch.findUnique.mockResolvedValue({ id: BRANCH_B });
        await service.create({ bookingId: 'b1', returnBranchId: BRANCH_B, odoEnd: 1500 });
        expect(prisma.vehicle.update).toHaveBeenCalledWith({ where: { id: 'v1' }, data: { branchId: BRANCH_B, mileage: 1500 } });
    });

    it('same branch and lower odometer → vehicle untouched', async () => {
        await service.create({ bookingId: 'b1', returnBranchId: BRANCH_A, odoEnd: 900 });
        expect(prisma.vehicle.update).not.toHaveBeenCalled();
    });

    it('uses the booking return branch when none is sent', async () => {
        booking.returnBranchId = BRANCH_B;
        prisma.branch.findUnique.mockResolvedValue({ id: BRANCH_B });
        await service.create({ bookingId: 'b1' });
        expect(prisma.vehicle.update).toHaveBeenCalledWith({ where: { id: 'v1' }, data: { branchId: BRANCH_B } });
    });

    it('rejects an unknown or malformed return branch', async () => {
        prisma.branch.findUnique.mockResolvedValue(null);
        await expect(service.create({ bookingId: 'b1', returnBranchId: BRANCH_B })).rejects.toThrow('không tồn tại');
        await expect(service.create({ bookingId: 'b1', returnBranchId: 'bad' })).rejects.toThrow('không hợp lệ');
    });

    it('creates the invoice if missing, applies the free deposit balance and recalculates', async () => {
        await service.create({ bookingId: 'b1' });
        expect(billing.createInvoiceForBooking).toHaveBeenCalledWith(prisma, 'b1');
        expect(billing.applyDepositTx).toHaveBeenCalledWith(prisma, 'inv1', 400_000);
        expect(billing.recalcInvoiceTotals).toHaveBeenCalledWith('inv1', prisma);
    });
});
