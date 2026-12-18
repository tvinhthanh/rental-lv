import { ConflictException } from '@nestjs/common';
import { MaintenanceService } from '@/modules/maintenance/maintenance.service';
import { auditMock, createPrismaMock, freezeTime, PrismaMock } from '../helpers/prisma-mock';

const NOW = '2026-12-18T03:00:00.000Z';

/**
 * In-memory tickets + one vehicle, so the derived status can be checked end to end.
 * Ticket filters used by the service: { vehicleId, status: { in }, maintenanceDate: { lte } }.
 */
function world(prisma: PrismaMock, vehicleStatus = 'AVAILABLE') {
    const vehicle = { id: 'v1', status: vehicleStatus };
    const tickets: any[] = [];
    let seq = 0;
    prisma.vehicle.findUnique.mockImplementation(async () => ({ ...vehicle }));
    prisma.vehicle.update.mockImplementation(async ({ data }: any) => Object.assign(vehicle, data));
    prisma.maintenance.create.mockImplementation(async ({ data }: any) => {
        const t = { id: `m${++seq}`, ...data };
        tickets.push(t);
        return t;
    });
    prisma.maintenance.findUnique.mockImplementation(async ({ where }: any) => tickets.find((t) => t.id === where.id) ?? null);
    prisma.maintenance.update.mockImplementation(async ({ where, data }: any) => {
        const t = tickets.find((x) => x.id === where.id);
        for (const [k, v] of Object.entries(data)) if (v !== undefined) t[k] = v;
        return t;
    });
    prisma.maintenance.delete.mockImplementation(async ({ where }: any) => tickets.splice(tickets.findIndex((t) => t.id === where.id), 1)[0]);
    prisma.maintenance.count.mockImplementation(async ({ where }: any) =>
        tickets.filter((t) => t.vehicleId === where.vehicleId && where.status.in.includes(t.status) && t.maintenanceDate <= where.maintenanceDate.lte).length,
    );
    return { vehicle, tickets };
}

describe('MaintenanceService vehicle status', () => {
    let prisma: PrismaMock;
    let service: MaintenanceService;

    beforeEach(() => {
        freezeTime(NOW);
        prisma = createPrismaMock();
        service = new MaintenanceService(prisma, auditMock());
    });
    afterEach(() => jest.useRealTimers());

    const base = { vehicleId: 'v1', title: '[AUDIT-TEST]' };

    it('A: a past DONE ticket does not put the car in MAINTENANCE; deleting it changes nothing', async () => {
        const w = world(prisma);
        const t = await service.create({ ...base, maintenanceDate: '2026-01-10T00:00:00Z', status: 'DONE' });
        expect(w.vehicle.status).toBe('AVAILABLE');
        await service.delete(t.id);
        expect(w.vehicle.status).toBe('AVAILABLE');
    });

    it('deleting the only open ticket releases the car', async () => {
        const w = world(prisma);
        const t = await service.create({ ...base, maintenanceDate: '2026-12-17T00:00:00Z' });
        expect(w.vehicle.status).toBe('MAINTENANCE');
        await service.delete(t.id);
        expect(w.vehicle.status).toBe('AVAILABLE');
    });

    it('B: a future ticket leaves the car AVAILABLE until its day; PUT DONE keeps it AVAILABLE', async () => {
        const w = world(prisma);
        const t = await service.create({ ...base, maintenanceDate: '2027-06-01T00:00:00Z' });
        expect(w.vehicle.status).toBe('AVAILABLE');
        await service.update(t.id, { status: 'DONE' });
        expect(w.vehicle.status).toBe('AVAILABLE');
    });

    it('PUT DONE on a due ticket releases the car', async () => {
        const w = world(prisma);
        const t = await service.create({ ...base, maintenanceDate: '2026-12-18T00:00:00Z', status: 'IN_PROGRESS' });
        expect(w.vehicle.status).toBe('MAINTENANCE');
        await service.update(t.id, { status: 'DONE' });
        expect(w.vehicle.status).toBe('AVAILABLE');
    });

    it('C: completing one of two open tickets keeps the car in MAINTENANCE', async () => {
        const w = world(prisma);
        const t1 = await service.create({ ...base, maintenanceDate: '2026-12-17T00:00:00Z' });
        const t2 = await service.create({ ...base, maintenanceDate: '2026-12-16T00:00:00Z' });
        await service.completeMaintenance(t1.id);
        expect(w.vehicle.status).toBe('MAINTENANCE');
        await service.completeMaintenance(t2.id);
        expect(w.vehicle.status).toBe('AVAILABLE');
    });

    it('D: an admin hold (UNAVAILABLE) survives creating and completing a ticket', async () => {
        const w = world(prisma, 'UNAVAILABLE');
        const t = await service.create({ ...base, maintenanceDate: '2026-12-17T00:00:00Z' });
        expect(w.vehicle.status).toBe('UNAVAILABLE');
        await service.completeMaintenance(t.id);
        expect(w.vehicle.status).toBe('UNAVAILABLE');
    });

    it('refuses an open ticket on a date covered by an active booking', async () => {
        world(prisma);
        prisma.booking.findFirst.mockResolvedValue({ bookingCode: 'BKG-1', status: 'CONTRACTED' });
        await expect(service.create({ ...base, maintenanceDate: '2026-12-20T00:00:00Z' })).rejects.toBeInstanceOf(ConflictException);
        expect(prisma.maintenance.create).not.toHaveBeenCalled();
        const where = prisma.booking.findFirst.mock.calls[0][0].where;
        expect(where.status.in).toEqual(expect.arrayContaining(['CONTRACTED', 'ONGOING']));
    });

    it('a DONE record is accepted even when a booking covers its date', async () => {
        world(prisma);
        prisma.booking.findFirst.mockResolvedValue({ bookingCode: 'BKG-1', status: 'CONTRACTED' });
        await expect(service.create({ ...base, maintenanceDate: '2026-12-20T00:00:00Z', status: 'DONE' })).resolves.toBeDefined();
    });

    it('the due sweep moves cars whose scheduled ticket has come', async () => {
        const w = world(prisma);
        await service.create({ ...base, maintenanceDate: '2026-12-19T00:00:00Z' });
        expect(w.vehicle.status).toBe('AVAILABLE');
        prisma.maintenance.findMany.mockResolvedValue([{ vehicleId: 'v1' }]);
        expect(await service.syncDueTickets(new Date('2026-12-19T01:00:00Z'))).toBe(1);
        expect(w.vehicle.status).toBe('MAINTENANCE');
    });
});
