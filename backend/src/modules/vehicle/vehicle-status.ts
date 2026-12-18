import { Prisma, PrismaClient } from '@prisma/client';

type Db = Prisma.TransactionClient | PrismaClient;

/**
 * Vehicle status model.
 *
 *  - Manual holds, set only by an admin: UNAVAILABLE, INACTIVE, RETIRED (SOLD is legacy, read-only).
 *    The system never overrides them; the car stays held until an admin sets it AVAILABLE again.
 *  - Derived states, never set by hand, recomputed by syncVehicleStatus():
 *      RENTED      ← an ONGOING booking whose car has been handed over and not yet returned
 *      MAINTENANCE ← an open (PENDING / IN_PROGRESS) maintenance ticket whose date has come
 *      AVAILABLE   ← none of the above
 *
 * There is no `previousStatus` column: the only "previous" state worth restoring is a manual hold,
 * and those are never overwritten, so recomputing gives the same result.
 */
export const VEHICLE_STATUSES = ['AVAILABLE', 'RENTED', 'MAINTENANCE', 'UNAVAILABLE', 'INACTIVE', 'RETIRED'] as const;
/** States an admin may set with PATCH /vehicles/:id/status (AVAILABLE = "release the manual hold"). */
export const MANUAL_VEHICLE_STATUSES = ['AVAILABLE', 'UNAVAILABLE', 'INACTIVE', 'RETIRED'] as const;
/** Holds the system must not override. */
export const MANUAL_HOLD_STATUSES = ['UNAVAILABLE', 'INACTIVE', 'RETIRED', 'SOLD'];
/** Out of service for good: hidden from the customer catalogue. */
export const RETIRED_STATUSES = ['INACTIVE', 'RETIRED', 'SOLD'];
/** Maintenance tickets that keep the car in the workshop. */
export const OPEN_MAINTENANCE_STATUSES = ['PENDING', 'IN_PROGRESS'];
export const MAINTENANCE_STATUSES = ['PENDING', 'IN_PROGRESS', 'DONE', 'CANCELLED'] as const;

/** Bookings that hold the car (same list as BookingService.ACTIVE_STATUSES). */
export const ACTIVE_BOOKING_STATUSES = ['PENDING', 'CONFIRMED', 'CONTRACTED', 'ONGOING'];

/** Cached vehicle lists/details (5 min) show the status, so drop them after a status change. */
export async function clearVehicleCache(redis?: { getClient(): any } | null) {
    try {
        const client = redis?.getClient();
        if (!client || client.status !== 'ready') return;
        const keys: string[] = await client.keys('vehicles:*');
        if (keys.length) await client.del(...keys);
    } catch {
        // Entries expire after 5 minutes anyway.
    }
}

/** True if the car is physically out: handed over on an ONGOING booking and not yet returned. */
export async function isVehicleOut(db: Db, vehicleId: string): Promise<boolean> {
    const ongoing = await db.booking.findMany({
        where: { vehicleId, status: 'ONGOING' },
        select: { handover: { select: { id: true } }, returnReport: { select: { id: true } } },
    });
    return ongoing.some((b) => !!b.handover && !b.returnReport);
}

/** The status the car should have, given its current (possibly manual) status. */
export async function derivedVehicleStatus(db: Db, vehicleId: string, current: string, now = new Date()): Promise<string> {
    if (MANUAL_HOLD_STATUSES.includes(current)) return current;
    if (await isVehicleOut(db, vehicleId)) return 'RENTED';
    const dueTicket = await db.maintenance.count({
        where: { vehicleId, status: { in: OPEN_MAINTENANCE_STATUSES }, maintenanceDate: { lte: now } },
    });
    return dueTicket > 0 ? 'MAINTENANCE' : 'AVAILABLE';
}

/**
 * Recompute and store the derived status. Call after anything that changes the inputs:
 * maintenance create/update/delete/complete, handover, return report, admin releasing a hold.
 * Returns { before, after } (both null if the vehicle does not exist).
 */
export async function syncVehicleStatus(db: Db, vehicleId: string, now = new Date()) {
    const v = await db.vehicle.findUnique({ where: { id: vehicleId }, select: { status: true } });
    if (!v) return { before: null, after: null };
    const after = await derivedVehicleStatus(db, vehicleId, v.status, now);
    if (after !== v.status) await db.vehicle.update({ where: { id: vehicleId }, data: { status: after } });
    return { before: v.status, after };
}
