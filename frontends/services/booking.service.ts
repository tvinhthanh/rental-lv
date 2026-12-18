import { APIRequest } from "@/lib/api";
const api = new APIRequest();

export interface BookingQuoteLine {
    date: string;
    kind: "weekday" | "weekend" | "holiday";
    hours?: number;
    rate: number;
    surcharge: number;
    ruleName?: string;
    amount: number;
}

export interface BookingQuote {
    days: number;
    lines: BookingQuoteLine[];
    baseAmount: number;
    memberDiscountPercent: number;
    memberDiscount: number;
    promotionId: string | null;
    promotionDiscount: number;
    promotionApplied: boolean;
    promotionError?: string;
    appliedDiscount: "PROMOTION" | "MEMBERSHIP" | null;
    discountAmount: number;
    totalAmount: number;
}



export const bookingService = {
    // Cho phép truyền query (customerId/status/branchId/page/limit...)
    list: (params?: Record<string, any>) => {
        const qs = new URLSearchParams();
        if (params) {
            Object.entries(params).forEach(([k, v]) => {
                if (v !== undefined && v !== null && v !== "") {
                    qs.append(k, String(v));
                }
            });
        }
        const suffix = qs.toString() ? `?${qs.toString()}` : "";
        return api.get(`/bookings${suffix}`);
    },
    // API trả thẳng object booking (kèm customer, vehicle, branch,...)
    get: (id: string) => api.get(`/bookings/${id}`),
    create: async (data: any) => {
        const res = await api.post("/bookings", data);
        // ⚡ API trả về trực tiếp booking object hoặc có thể wrap trong .data
        return res?.data || res;
    },
    updateStatus: (id: string, status: string) =>
        api.put(`/bookings/${id}/status/${status}`).then(r => r.data),
    /** Server price for a booking form: same formula and discount rule as creating the booking. */
    quote: (data: { vehicleId: string; pickupDate: string; returnDate: string; promotionId?: string; customerId?: string }) =>
        api.post("/bookings/quote", data).then((r: any) => (r?.baseAmount === undefined && r?.data ? r.data : r) as BookingQuote),
    getDateAvailable: (vehicleId: string) => api.get(`/bookings/cars/${vehicleId}`).then(r => r.data),
    /** Newest first, paged on the server (default 200, max 500). `status`: comma list. */
    async getByBranch(branchId: string, params?: { status?: string; page?: number; limit?: number }) {
        const qs = new URLSearchParams(Object.entries(params ?? {}).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)])).toString();
        const res = await api.get(`/bookings/branch/${branchId}${qs ? `?${qs}` : ''}`);
        return res;
    }
};
