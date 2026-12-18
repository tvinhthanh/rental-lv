import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { DepositService } from '@/modules/deposit/deposit.service';
import { auditMock, createPrismaMock, PrismaMock } from '../helpers/prisma-mock';

jest.mock('@/modules/contact/contract-pdf', () => ({ DEFAULT_CONTRACT_TERMS: '', renderContractPdf: jest.fn() }));

describe('DepositService.refund', () => {
    let prisma: PrismaMock;
    let service: DepositService;
    let deposit: any;

    beforeEach(() => {
        prisma = createPrismaMock();
        service = new DepositService(prisma, auditMock(), {} as any);
        deposit = { id: 'd1', bookingId: 'b1', totalAmount: 500_000, usedAmount: 0, refundedAmount: 0, status: 'HELD' };
        prisma.deposit.findUnique.mockImplementation(async () => deposit);
    });

    const bookingIs = (status: string, returnReport: any = null) =>
        prisma.booking.findUnique.mockResolvedValue({ status, returnReport });

    it.each(['PENDING', 'CONFIRMED', 'CONTRACTED', 'ONGOING'])('refused while the car is not back (%s, no return report)', async (status) => {
        bookingIs(status);
        await expect(service.refund('d1', { amount: 100_000 })).rejects.toThrow('Xe chưa được trả');
        expect(prisma.deposit.updateMany).not.toHaveBeenCalled();
    });

    it('allowed for an ONGOING booking once the return report exists', async () => {
        bookingIs('ONGOING', { id: 'r1' });
        await expect(service.refund('d1', { amount: 100_000 })).resolves.toBeDefined();
    });

    it.each(['COMPLETED', 'CANCELLED'])('allowed for a %s booking', async (status) => {
        bookingIs(status);
        await expect(service.refund('d1', { amount: 100_000 })).resolves.toBeDefined();
    });

    it('PENDING_REFUND → REFUNDED when the whole balance is refunded', async () => {
        bookingIs('CANCELLED');
        deposit.status = 'PENDING_REFUND';
        await service.refund('d1', { amount: 500_000 });
        expect(prisma.deposit.updateMany).toHaveBeenCalledWith({
            where: { id: 'd1', usedAmount: 0, refundedAmount: 0 },
            data: { refundedAmount: 500_000, status: 'REFUNDED' },
        });
        expect(prisma.depositDetail.create).toHaveBeenCalledWith({ data: expect.objectContaining({ itemType: 'REFUND', amount: -500_000 }) });
    });

    it('partial refund keeps the status', async () => {
        bookingIs('CANCELLED');
        deposit.status = 'PENDING_REFUND';
        await service.refund('d1', { amount: 200_000 });
        expect(prisma.deposit.updateMany.mock.calls[0][0].data).toEqual({ refundedAmount: 200_000, status: 'PENDING_REFUND' });
    });

    it('used + refunded covering the total counts as fully refunded', async () => {
        bookingIs('COMPLETED');
        deposit.usedAmount = 300_000;
        await service.refund('d1', { amount: 200_000 });
        expect(prisma.deposit.updateMany.mock.calls[0][0].data.status).toBe('REFUNDED');
    });

    it('cannot refund more than the remaining balance', async () => {
        bookingIs('COMPLETED');
        deposit.usedAmount = 300_000;
        deposit.refundedAmount = 100_000;
        await expect(service.refund('d1', { amount: 100_001 })).rejects.toThrow('exceeds remaining deposit (100000)');
    });

    it('conflict on a concurrent change', async () => {
        bookingIs('COMPLETED');
        prisma.deposit.updateMany.mockResolvedValue({ count: 0 });
        await expect(service.refund('d1', { amount: 1 })).rejects.toBeInstanceOf(ConflictException);
        expect(prisma.depositDetail.create).not.toHaveBeenCalled();
    });

    it('404 for an unknown deposit', async () => {
        prisma.deposit.findUnique.mockResolvedValue(null);
        await expect(service.refund('x', { amount: 1 })).rejects.toBeInstanceOf(NotFoundException);
    });

    it('create refuses a closed booking', async () => {
        prisma.booking.findUnique.mockResolvedValue({ status: 'CANCELLED' });
        await expect(service.create({ bookingId: 'b1', totalAmount: 1 } as any)).rejects.toBeInstanceOf(BadRequestException);
    });
});
