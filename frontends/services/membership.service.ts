import { APIRequest } from "@/lib/api";
import { toQueryString } from "@/lib/query-string";

const api = new APIRequest();

export type PaidTier = "PREMIUM" | "VIP";
export type PaymentMethod = "STRIPE" | "CASH";

export interface MembershipPlan {
    tier: PaidTier;
    name: string;
    monthlyPrice: number;
    discountPercent: number;
    features: string[];
}

export interface MembershipOrder {
    id: string;
    orderNo: string;
    customerId: string;
    tier: PaidTier;
    months: number;
    amount: number;
    method: PaymentMethod;
    status: "PENDING" | "PAID" | "CANCELLED";
    paidAt?: string | null;
    startsAt?: string | null;
    expiresAt?: string | null;
    createdAt: string;
    customer?: { id: string; fullName: string; phone?: string; email?: string };
}

export interface MyMembership {
    tier: string;
    expiresAt: string | null;
    active: boolean;
    discountPercent: number;
    loyaltyTier: string;
    loyaltyPoints: number;
    pendingOrders: MembershipOrder[];
}

export const membershipService = {
    plans: (): Promise<{ plans: MembershipPlan[]; periods: number[] }> => api.get("/membership/plans"),
    me: (): Promise<MyMembership> => api.get("/membership/me"),
    checkout: (data: { tier: PaidTier; months: number; method: PaymentMethod; customerId?: string }): Promise<{
        order: MembershipOrder;
        clientSecret?: string;
        paymentIntentId?: string;
    }> => api.post("/membership/checkout", data),
    orders: (params?: Record<string, any>): Promise<{ items: MembershipOrder[]; total: number }> =>
        api.get(`/membership/orders${toQueryString(params)}`),
    confirm: (id: string) => api.post(`/membership/orders/${id}/confirm`, {}),
    cancel: (id: string) => api.post(`/membership/orders/${id}/cancel`, {}),
};
