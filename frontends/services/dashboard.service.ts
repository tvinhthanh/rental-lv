import { APIRequest } from "@/lib/api";
const api = new APIRequest();

export interface DashboardStats {
    generatedAt: string;
    totalBookings: number;
    completedBookings: number;
    pendingBookings: number;
    /** ONGOING only: car handed over. */
    ongoingBookings: number;
    /** CONFIRMED + CONTRACTED: car not handed over yet. */
    upcomingBookings?: number;
    confirmedBookings?: number;
    contractedBookings?: number;
    cancelledBookings?: number;
    cancellationRate?: number;
    bookingsByStatus?: Record<string, number>;
    revenue: number;
    totalVehicles: number;
    availableVehicles: number;
    rentedVehicles: number;
    maintenanceVehicles: number;
    vehiclesWithDocuments: number;
    vehiclesWithoutDocuments: number;
    totalCustomers: number;
    totalEmployees: number;
    totalBranches: number;
    activeBranches: number;
    /** month is YYYY-MM */
    bookingsByMonth: { month: string; bookings: number }[];
    revenueByMonth: { month: string; revenue: number }[];
    vehiclesByBranch: { name: string; vehicles: number; available: number }[];
    employeesByBranch: { name: string; employees: number }[];
}

export const dashboardService = {
    // GET /dashboard/stats (admin): counted in the database, cached 60 s server-side
    async stats(): Promise<DashboardStats> {
        const res: any = await api.get(`/dashboard/stats`);
        return res?.data ?? res;
    },
};
