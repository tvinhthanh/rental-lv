import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { RedisService } from '@/shared/redis/redis.service';
import { documentReadyVehicleIds } from '@/common/utils/vehicle-document-checker';

const CACHE_KEY = 'dashboard:stats';
const LOCK_KEY = 'dashboard:stats:refreshing';
/** Numbers older than this are recomputed in the background; the old ones are served meanwhile. */
const FRESH_SECONDS = 60;
/** How long a computed result may still be served while a refresh runs (or after one failed). */
const KEEP_SECONDS = 24 * 3600;
const TZ = 'Asia/Ho_Chi_Minh';

/**
 * Admin dashboard numbers, computed in the database.
 * The page used to fetch the first 100 bookings/invoices and count them in the browser,
 * so every figure was wrong past 100 rows. Counts here use indexes (count command, COUNT_SCAN);
 * the result is cached because the page is opened often and the numbers move slowly.
 *
 * Stale-while-revalidate: with ~1M bookings and ~900k payments a full computation takes about a
 * second, so after the first minute nobody waits for it. A stale result is returned at once and one
 * request (guarded by a Redis lock) recomputes it in the background.
 */
@Injectable()
export class DashboardService {
    private readonly logger = new Logger(DashboardService.name);

    constructor(private prisma: PrismaService, private redis: RedisService) { }

    async stats() {
        let cached: { at: number; data: unknown } | null = null;
        try {
            const raw = await this.redis.get(CACHE_KEY);
            if (raw) cached = JSON.parse(raw);
        } catch (err) {
            this.logger.warn(`cache read failed: ${(err as Error).message}`);
        }
        if (cached?.data) {
            if (Date.now() - cached.at > FRESH_SECONDS * 1000) void this.refreshInBackground();
            return cached.data;
        }
        return this.computeAndStore();
    }

    private async computeAndStore() {
        const data = await this.compute();
        this.redis.set(CACHE_KEY, JSON.stringify({ at: Date.now(), data }), KEEP_SECONDS).catch(() => undefined);
        return data;
    }

    private async refreshInBackground() {
        try {
            // One refresh at a time across all backend instances; the lock expires if this process dies.
            const got = await this.redis.getClient().set(LOCK_KEY, '1', 'EX', 30, 'NX');
            if (got !== 'OK') return;
            await this.computeAndStore();
            await this.redis.del(LOCK_KEY);
        } catch (err) {
            this.logger.warn(`background refresh failed: ${(err as Error).message}`);
        }
    }

    private async count(collection: string, query?: Record<string, unknown>) {
        const res = (await this.prisma.$runCommandRaw({ count: collection, ...(query && { query }) } as any)) as { n?: number };
        return Number(res.n ?? 0);
    }

    /** First day of the month, `back` months ago, at local midnight. */
    private monthStart(back: number) {
        const now = new Date();
        return new Date(now.getFullYear(), now.getMonth() - back, 1);
    }

    /** The last six months as YYYY-MM keys, oldest first. */
    private lastMonths() {
        return Array.from({ length: 6 }, (_, i) => {
            const d = this.monthStart(5 - i);
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        });
    }

    private async compute() {
        const since = this.monthStart(5);
        const months = this.lastMonths();
        const now = new Date();

        const [
            allBookings, completed, pending, ongoing, confirmed, contracted, cancelled,
            totalCustomers, totalEmployees,
            revenueRows, revenueByMonthRows, bookingsByMonthRows,
            vehiclesByBranchStatus, employeesByBranch, branches, readyVehicleIds,
        ] = await Promise.all([
            this.count('Booking'),
            this.count('Booking', { status: 'COMPLETED' }),
            this.count('Booking', { status: 'PENDING' }),
            this.count('Booking', { status: 'ONGOING' }),
            this.count('Booking', { status: 'CONFIRMED' }),
            this.count('Booking', { status: 'CONTRACTED' }),
            this.count('Booking', { status: 'CANCELLED' }),
            this.count('Customer'),
            this.count('Employee'),
            // Net of refunds: refunds are stored as negative SUCCESS payments. Raw pipeline so MongoDB can
            // answer it from the (status, paidAt, amount) index without reading the documents.
            this.prisma.payment.aggregateRaw({
                pipeline: [{ $match: { status: 'SUCCESS' } }, { $group: { _id: null, total: { $sum: '$amount' } } }],
            }),
            this.prisma.payment.aggregateRaw({
                pipeline: [
                    { $match: { status: 'SUCCESS', paidAt: { $gte: { $date: since.toISOString() } } } },
                    { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$paidAt', timezone: TZ } }, revenue: { $sum: '$amount' } } },
                ],
            }),
            this.prisma.booking.aggregateRaw({
                pipeline: [
                    // Cancelled bookings (incl. the 30-minute holds that lapse) are not demand that turned into rentals.
                    { $match: { createdAt: { $gte: { $date: since.toISOString() } }, status: { $ne: 'CANCELLED' } } },
                    { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt', timezone: TZ } }, bookings: { $sum: 1 } } },
                ],
            }),
            this.prisma.vehicle.groupBy({ by: ['branchId', 'status'], _count: { _all: true } }),
            this.prisma.employee.groupBy({ by: ['branchId'], _count: { _all: true } }),
            this.prisma.branch.findMany({ select: { id: true, name: true, isActive: true }, orderBy: { name: 'asc' } }),
            documentReadyVehicleIds(this.prisma),
        ]);

        const revenueByMonthMap = new Map((revenueByMonthRows as unknown as { _id: string; revenue: number }[]).map((r) => [r._id, r.revenue]));
        const bookingsByMonthMap = new Map((bookingsByMonthRows as unknown as { _id: string; bookings: number }[]).map((r) => [r._id, r.bookings]));

        const vehicleStatus: Record<string, number> = {};
        const perBranch = new Map<string, { vehicles: number; available: number }>();
        for (const row of vehiclesByBranchStatus) {
            const n = row._count._all;
            vehicleStatus[row.status] = (vehicleStatus[row.status] ?? 0) + n;
            const b = perBranch.get(row.branchId) ?? { vehicles: 0, available: 0 };
            b.vehicles += n;
            if (row.status === 'AVAILABLE') b.available += n;
            perBranch.set(row.branchId, b);
        }
        const totalVehicles = Object.values(vehicleStatus).reduce((a, b) => a + b, 0);

        const vehiclesWithDocuments = readyVehicleIds.length;

        const employeesPerBranch = new Map(employeesByBranch.map((e) => [e.branchId, e._count._all]));

        return {
            generatedAt: now.toISOString(),
            // Bookings that were not cancelled; cancellations are reported separately.
            totalBookings: Math.max(0, allBookings - cancelled),
            completedBookings: completed,
            pendingBookings: pending,
            /** Car handed over, not yet completed. */
            ongoingBookings: ongoing,
            /** Confirmed or contracted, car not handed over yet. */
            upcomingBookings: confirmed + contracted,
            confirmedBookings: confirmed,
            contractedBookings: contracted,
            cancelledBookings: cancelled,
            cancellationRate: allBookings > 0 ? Math.round((cancelled / allBookings) * 1000) / 10 : 0,
            bookingsByStatus: { PENDING: pending, CONFIRMED: confirmed, CONTRACTED: contracted, ONGOING: ongoing, COMPLETED: completed, CANCELLED: cancelled },
            revenue: (revenueRows as unknown as { total: number }[])[0]?.total ?? 0,
            totalVehicles,
            availableVehicles: vehicleStatus.AVAILABLE ?? 0,
            rentedVehicles: vehicleStatus.RENTED ?? 0,
            maintenanceVehicles: vehicleStatus.MAINTENANCE ?? 0,
            vehiclesWithDocuments,
            vehiclesWithoutDocuments: Math.max(0, totalVehicles - vehiclesWithDocuments),
            totalCustomers,
            totalEmployees,
            totalBranches: branches.length,
            activeBranches: branches.filter((b) => b.isActive !== false).length,
            bookingsByMonth: months.map((month) => ({ month, bookings: bookingsByMonthMap.get(month) ?? 0 })),
            revenueByMonth: months.map((month) => ({ month, revenue: revenueByMonthMap.get(month) ?? 0 })),
            vehiclesByBranch: branches.map((b) => ({ name: b.name, vehicles: perBranch.get(b.id)?.vehicles ?? 0, available: perBranch.get(b.id)?.available ?? 0 })),
            employeesByBranch: branches.map((b) => ({ name: b.name, employees: employeesPerBranch.get(b.id) ?? 0 })),
        };
    }
}
