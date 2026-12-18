import { derivedVehicleStatus, syncVehicleStatus } from '@/modules/vehicle/vehicle-status';
import { createPrismaMock, PrismaMock } from '../helpers/prisma-mock';

describe('vehicle status derivation', () => {
    let prisma: PrismaMock;
    beforeEach(() => {
        prisma = createPrismaMock();
    });

    it.each(['UNAVAILABLE', 'INACTIVE', 'RETIRED', 'SOLD'])('keeps a manual hold (%s)', async (status) => {
        prisma.maintenance.count.mockResolvedValue(2);
        expect(await derivedVehicleStatus(prisma, 'v1', status)).toBe(status);
    });

    it('RENTED while an ONGOING booking is handed over and not returned', async () => {
        prisma.booking.findMany.mockResolvedValue([{ handover: { id: 'h' }, returnReport: null }]);
        expect(await derivedVehicleStatus(prisma, 'v1', 'AVAILABLE')).toBe('RENTED');
    });

    it('not RENTED once the return report exists (booking still ONGOING until paid)', async () => {
        prisma.booking.findMany.mockResolvedValue([{ handover: { id: 'h' }, returnReport: { id: 'r' } }]);
        expect(await derivedVehicleStatus(prisma, 'v1', 'RENTED')).toBe('AVAILABLE');
    });

    it('MAINTENANCE only for open tickets whose date has come', async () => {
        const now = new Date('2026-12-18T00:00:00Z');
        prisma.maintenance.count.mockResolvedValue(1);
        expect(await derivedVehicleStatus(prisma, 'v1', 'AVAILABLE', now)).toBe('MAINTENANCE');
        expect(prisma.maintenance.count).toHaveBeenCalledWith({
            where: { vehicleId: 'v1', status: { in: ['PENDING', 'IN_PROGRESS'] }, maintenanceDate: { lte: now } },
        });
        prisma.maintenance.count.mockResolvedValue(0);
        expect(await derivedVehicleStatus(prisma, 'v1', 'MAINTENANCE', now)).toBe('AVAILABLE');
    });

    it('sync writes only when the status changes', async () => {
        prisma.vehicle.findUnique.mockResolvedValue({ status: 'AVAILABLE' });
        expect(await syncVehicleStatus(prisma, 'v1')).toEqual({ before: 'AVAILABLE', after: 'AVAILABLE' });
        expect(prisma.vehicle.update).not.toHaveBeenCalled();

        prisma.vehicle.findUnique.mockResolvedValue({ status: 'MAINTENANCE' });
        expect(await syncVehicleStatus(prisma, 'v1')).toEqual({ before: 'MAINTENANCE', after: 'AVAILABLE' });
        expect(prisma.vehicle.update).toHaveBeenCalledWith({ where: { id: 'v1' }, data: { status: 'AVAILABLE' } });
    });
});
