import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ContractService } from '@/modules/contact/contract.service';
import { auditMock, createPrismaMock, PrismaMock } from '../helpers/prisma-mock';

jest.mock('@/modules/contact/contract-pdf', () => ({ DEFAULT_CONTRACT_TERMS: 'DEFAULT TERMS', renderContractPdf: jest.fn() }));

describe('ContractService', () => {
    let prisma: PrismaMock;
    let audit: any;
    let service: ContractService;
    let booking: any;

    beforeEach(() => {
        prisma = createPrismaMock();
        audit = auditMock();
        service = new ContractService(prisma, audit, { uploadFile: jest.fn() } as any);
        jest.spyOn(service, 'refreshPdfLater').mockImplementation(() => undefined);

        booking = {
            id: 'b1', status: 'CONFIRMED', totalAmount: 1_234_567,
            pickupDate: new Date('2026-12-20T01:00:00Z'), returnDate: new Date('2026-12-22T01:00:00Z'),
            customer: { fullName: 'Nguyễn Văn A', phone: '0900000000' },
        };
        prisma.booking.findUnique.mockImplementation(async () => booking);
        prisma.contract.create.mockImplementation(async ({ data }: any) => ({ id: 'k1', ...data }));
        prisma.contract.findUnique.mockImplementation(async () => ({ id: 'k1', status: 'DRAFT', booking }));
    });

    describe('create', () => {
        it.each(['PENDING', 'CONFIRMED'])('creates a DRAFT contract for a %s booking and moves it to CONTRACTED', async (status) => {
            booking.status = status;
            await service.create({ bookingId: 'b1' }, { id: 'u1', name: 'Staff' });
            expect(prisma.booking.updateMany).toHaveBeenCalledWith({
                where: { id: 'b1', status: { in: ['PENDING', 'CONFIRMED'] } }, data: { status: 'CONTRACTED' },
            });
            expect(prisma.contract.create.mock.calls[0][0].data).toMatchObject({
                bookingId: 'b1', status: 'DRAFT', startDate: booking.pickupDate, endDate: booking.returnDate,
                totalAmount: 1_234_567, terms: 'DEFAULT TERMS', createdBy: 'Staff',
            });
        });

        it.each(['CONTRACTED', 'ONGOING', 'COMPLETED', 'CANCELLED'])('refuses a %s booking', async (status) => {
            booking.status = status;
            await expect(service.create({ bookingId: 'b1' })).rejects.toBeInstanceOf(BadRequestException);
            expect(prisma.contract.create).not.toHaveBeenCalled();
        });

        it('default deposit is 30% rounded to 1,000 đ', async () => {
            await service.create({ bookingId: 'b1' });
            expect(prisma.contract.create.mock.calls[0][0].data.depositAmount).toBe(370_000);
        });

        it('uses the configured deposit percent', async () => {
            prisma.systemConfig.findMany.mockResolvedValue([{ key: 'contractDepositPercent', value: '50' }]);
            await service.create({ bookingId: 'b1' });
            expect(prisma.contract.create.mock.calls[0][0].data.depositAmount).toBe(617_000);
        });

        it('falls back to 30% when the configured percent is out of range', async () => {
            prisma.systemConfig.findMany.mockResolvedValue([{ key: 'contractDepositPercent', value: '150' }]);
            await expect(service.defaults()).resolves.toMatchObject({ depositPercent: 30 });
        });

        it('deposit may equal the total but not exceed it, nor be negative', async () => {
            await expect(service.create({ bookingId: 'b1', depositAmount: 1_234_567 })).resolves.toBeDefined();
            await expect(service.create({ bookingId: 'b1', depositAmount: 1_234_568 })).rejects.toThrow('không được lớn hơn');
            await expect(service.create({ bookingId: 'b1', depositAmount: -1 })).rejects.toThrow('không hợp lệ');
        });

        it('requires customer name and phone', async () => {
            booking.customer.phone = null;
            await expect(service.create({ bookingId: 'b1' })).rejects.toBeInstanceOf(BadRequestException);
        });

        it('fails when the booking changed status meanwhile', async () => {
            prisma.booking.updateMany.mockResolvedValue({ count: 0 });
            await expect(service.create({ bookingId: 'b1' })).rejects.toThrow('Booking status changed');
            expect(prisma.contract.create).not.toHaveBeenCalled();
        });

        it('404 for an unknown booking', async () => {
            prisma.booking.findUnique.mockResolvedValue(null);
            await expect(service.create({ bookingId: 'x' })).rejects.toBeInstanceOf(NotFoundException);
        });
    });

    describe('update', () => {
        it('only a DRAFT can be edited, deposit ≤ total', async () => {
            prisma.contract.findUnique.mockResolvedValue({ id: 'k1', status: 'DRAFT', totalAmount: 1_000_000, booking });
            await expect(service.update('k1', { depositAmount: 1_000_001 })).rejects.toBeInstanceOf(BadRequestException);
            await expect(service.update('k1', { depositAmount: 500_000 })).resolves.toBeDefined();
            prisma.contract.findUnique.mockResolvedValue({ id: 'k1', status: 'SIGNED', totalAmount: 1_000_000, booking });
            await expect(service.update('k1', { notes: 'x' })).rejects.toThrow('đã ký');
        });
    });

    describe('sign', () => {
        const sig = { customerSignature: 'data:image/png;base64,AA==', employeeSignature: 'data:image/png;base64,AA==', signedBy: ' Staff ' };

        it('signs a DRAFT contract of a CONTRACTED booking', async () => {
            booking.status = 'CONTRACTED';
            await service.sign('k1', sig, 'u1');
            expect(prisma.contract.updateMany).toHaveBeenCalledWith({
                where: { id: 'k1', status: 'DRAFT' },
                data: expect.objectContaining({ status: 'SIGNED', signedBy: 'Staff', signedAt: expect.any(Date) }),
            });
        });

        it.each(['SIGNED', 'COMPLETED', 'CANCELLED'])('refuses a %s contract', async (status) => {
            booking.status = 'CONTRACTED';
            prisma.contract.findUnique.mockResolvedValue({ id: 'k1', status, booking });
            await expect(service.sign('k1', sig)).rejects.toBeInstanceOf(BadRequestException);
            expect(prisma.contract.updateMany).not.toHaveBeenCalled();
        });

        it.each(['CONFIRMED', 'CANCELLED', 'ONGOING'])('refuses when the booking is %s', async (status) => {
            booking.status = status;
            await expect(service.sign('k1', sig)).rejects.toBeInstanceOf(BadRequestException);
            expect(prisma.contract.updateMany).not.toHaveBeenCalled();
        });

        it('refuses when signed concurrently', async () => {
            booking.status = 'CONTRACTED';
            prisma.contract.updateMany.mockResolvedValue({ count: 0 });
            await expect(service.sign('k1', sig)).rejects.toBeInstanceOf(BadRequestException);
        });
    });

    describe('changeStatus', () => {
        it('only SIGNED → COMPLETED once the booking is COMPLETED', async () => {
            prisma.contract.findUnique.mockResolvedValue({ id: 'k1', status: 'SIGNED', booking: { status: 'COMPLETED' } });
            await expect(service.changeStatus('k1', 'COMPLETED')).resolves.toBeDefined();
            await expect(service.changeStatus('k1', 'CANCELLED')).rejects.toBeInstanceOf(BadRequestException);
            prisma.contract.findUnique.mockResolvedValue({ id: 'k1', status: 'SIGNED', booking: { status: 'ONGOING' } });
            await expect(service.changeStatus('k1', 'COMPLETED')).rejects.toBeInstanceOf(BadRequestException);
            prisma.contract.findUnique.mockResolvedValue({ id: 'k1', status: 'DRAFT', booking: { status: 'COMPLETED' } });
            await expect(service.changeStatus('k1', 'SIGNED')).rejects.toBeInstanceOf(BadRequestException);
        });
    });

    describe('delete', () => {
        const withBooking = (contractStatus: string, bookingStatus: string, handover: any = null) =>
            prisma.contract.findUnique.mockResolvedValue({ id: 'k1', status: contractStatus, booking: { id: 'b1', status: bookingStatus, handover } });

        it('DRAFT of a CONTRACTED booking: deleted and booking back to CONFIRMED', async () => {
            withBooking('DRAFT', 'CONTRACTED');
            await service.delete('k1', 'admin');
            expect(prisma.booking.updateMany).toHaveBeenCalledWith({ where: { id: 'b1', status: 'CONTRACTED' }, data: { status: 'CONFIRMED' } });
            expect(prisma.contract.delete).toHaveBeenCalledWith({ where: { id: 'k1' } });
            expect(audit.log).toHaveBeenCalledWith('admin', 'DELETE', 'Contract', 'k1', { bookingId: 'b1', bookingStatusBefore: 'CONTRACTED' });
        });

        it('refuses a SIGNED contract', async () => {
            withBooking('SIGNED', 'CONTRACTED');
            await expect(service.delete('k1')).rejects.toBeInstanceOf(BadRequestException);
            expect(prisma.contract.delete).not.toHaveBeenCalled();
        });

        it('refuses after handover or once ONGOING/COMPLETED', async () => {
            withBooking('DRAFT', 'CONTRACTED', { id: 'h1' });
            await expect(service.delete('k1')).rejects.toBeInstanceOf(BadRequestException);
            withBooking('DRAFT', 'ONGOING');
            await expect(service.delete('k1')).rejects.toBeInstanceOf(BadRequestException);
            withBooking('COMPLETED', 'COMPLETED');
            await expect(service.delete('k1')).rejects.toBeInstanceOf(BadRequestException);
            expect(prisma.contract.delete).not.toHaveBeenCalled();
        });

        it('a booking not CONTRACTED (e.g. cancelled) is left as is', async () => {
            withBooking('CANCELLED', 'CANCELLED');
            await service.delete('k1');
            expect(prisma.booking.updateMany).not.toHaveBeenCalled();
            expect(prisma.contract.delete).toHaveBeenCalled();
        });

        it('fails if the booking moved on meanwhile', async () => {
            withBooking('DRAFT', 'CONTRACTED');
            prisma.booking.updateMany.mockResolvedValue({ count: 0 });
            await expect(service.delete('k1')).rejects.toBeInstanceOf(BadRequestException);
            expect(prisma.contract.delete).not.toHaveBeenCalled();
        });

        it('404 for an unknown contract', async () => {
            prisma.contract.findUnique.mockResolvedValue(null);
            await expect(service.delete('x')).rejects.toBeInstanceOf(NotFoundException);
        });
    });

    describe('syncWithBooking (static)', () => {
        const sync = (status: string | null, event: 'CANCELLED' | 'COMPLETED' | 'UPDATED') => {
            prisma.contract.findUnique.mockResolvedValue(status ? { id: 'k1', status, depositAmount: 800_000 } : null);
            return ContractService.syncWithBooking(prisma, 'b1', event);
        };

        it('no contract → null', async () => {
            await expect(sync(null, 'CANCELLED')).resolves.toBeNull();
        });

        it.each(['DRAFT', 'SIGNED'])('CANCELLED cancels a %s contract and asks for a reprint', async (status) => {
            await expect(sync(status, 'CANCELLED')).resolves.toBe('k1');
            expect(prisma.contract.update).toHaveBeenCalledWith({ where: { id: 'k1' }, data: { status: 'CANCELLED', cancelledAt: expect.any(Date) } });
        });

        it('CANCELLED leaves a COMPLETED contract alone', async () => {
            await expect(sync('COMPLETED', 'CANCELLED')).resolves.toBeNull();
            expect(prisma.contract.update).not.toHaveBeenCalled();
        });

        it('COMPLETED completes a SIGNED contract only', async () => {
            await expect(sync('SIGNED', 'COMPLETED')).resolves.toBeNull();
            expect(prisma.contract.update).toHaveBeenCalledWith({ where: { id: 'k1' }, data: { status: 'COMPLETED' } });
            prisma.contract.update.mockClear();
            await sync('DRAFT', 'COMPLETED');
            expect(prisma.contract.update).not.toHaveBeenCalled();
        });

        it('UPDATED copies dates/amount into a DRAFT and caps the deposit at the new total', async () => {
            prisma.booking.findUniqueOrThrow.mockResolvedValue({ ...booking, totalAmount: 500_000 });
            await expect(sync('DRAFT', 'UPDATED')).resolves.toBe('k1');
            expect(prisma.contract.update).toHaveBeenCalledWith({
                where: { id: 'k1' },
                data: { startDate: booking.pickupDate, endDate: booking.returnDate, totalAmount: 500_000, depositAmount: 500_000 },
            });
        });

        it('UPDATED never touches a SIGNED contract', async () => {
            await expect(sync('SIGNED', 'UPDATED')).resolves.toBeNull();
            expect(prisma.contract.update).not.toHaveBeenCalled();
        });
    });
});
