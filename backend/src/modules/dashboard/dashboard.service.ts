import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { RedisService } from '@/shared/redis/redis.service';

const CACHE_KEY = 'dashboard:stats';
const CACHE_SECONDS = 60;
const TZ = 'Asia/Ho_Chi_Minh';
const REQUIRED_DOCS = ['REGISTRATION', 'INSURANCE'];

/**
 * Admin dashboard numbers, computed in the database.
 * The page used to fetch the first 100 bookings/invoices and count them in the browser,
 * so every figure was wrong past 100 rows. Counts here use indexes (count command, COUNT_SCAN);
 * the result is cached for a minute because the page is opened often and the numbers move slowly.
 */
@Injectable()
export class DashboardService {
    private readonly logger = new Logger(DashboardService.name);

    constructor(private prisma: PrismaService, private redis: RedisService) { }

    async stats() {
        try {
            const cached = await this.redis.get(CACHE_KEY);
            if (cached) return JSON.parse(cached);
        } catch (err) {
            this.logger.warn(`cache read failed: ${(err as Error).message}`);
        }
        const result = await this.compute();
        this.redis.set(CACHE_KEY, JSON.stringify(result), CACHE_SECONDS).catch(() => undefined);
        return result;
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
            totalBookings, completed, pending, ongoing, confirmed,
            totalCustomers, totalEmployees,
            revenueRows, revenueByMonthRows, bookingsByMonthRows,
            vehiclesByBranchStatus, employeesByBranch, branches, validDocs,
        ] = await Promise.all([
            this.count('Booking'),
            this.count('Booking', { status: 'COMPLETED' }),
            this.count('Booking', { status: 'PENDING' }),
            this.count('Booking', { status: 'ONGOING' }),
            this.count('Booking', { status: 'CONFIRMED' }),
            this.count('Customer'),
            this.count('Employee'),
            // Net of refunds: refunds are stored as negative SUCCESS payments.
            this.prisma.payment.aggregate({ where: { status: 'SUCCESS' }, _sum: { amount: true } }),
            this.prisma.payment.aggregateRaw({
                pipeline: [
                    { $match: { status: 'SUCCESS', paidAt: { $gte: { $date: since.toISOString() } } } },
                    { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$paidAt', timezone: TZ } }, revenue: { $sum: '$amount' } } },
                ],
            }),
            this.prisma.booking.aggregateRaw({
                pipeline: [
                    { $match: { createdAt: { $gte: { $date: since.toISOString() } } } },
                    { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt', timezone: TZ } }, bookings: { $sum: 1 } } },
                ],
            }),
            this.prisma.vehicle.groupBy({ by: ['branchId', 'status'], _count: { _all: true } }),
            this.prisma.employee.groupBy({ by: ['branchId'], _count: { _all: true } }),
            this.prisma.branch.findMany({ select: { id: true, name: true, isActive: true }, orderBy: { name: 'asc' } }),
            this.prisma.vehicleDocument.findMany({
                where: { docType: { in: REQUIRED_DOCS }, OR: [{ expiresAt: null }, { expiresAt: { isSet: false } }, { expiresAt: { gte: now } }] },
                select: { vehicleId: true, docType: true },
            }),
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

        // A vehicle is ready when it has every required document, none expired.
        const docsByVehicle = new Map<string, Set<string>>();
        for (const d of validDocs) {
            const set = docsByVehicle.get(d.vehicleId) ?? new Set<string>();
            set.add(d.docType);
            docsByVehicle.set(d.vehicleId, set);
        }
        const vehiclesWithDocuments = [...docsByVehicle.values()].filter((s) => REQUIRED_DOCS.every((t) => s.has(t))).length;

        const employeesPerBranch = new Map(employeesByBranch.map((e) => [e.branchId, e._count._all]));

        return {
            generatedAt: now.toISOString(),
            totalBookings,
            completedBookings: completed,
            pendingBookings: pending,
            ongoingBookings: ongoing + confirmed,
            revenue: revenueRows._sum.amount ?? 0,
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
