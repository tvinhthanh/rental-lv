import { APIRequest } from "@/lib/api";
const api = new APIRequest();

export type LeadStatus = "NEW" | "CONTACTED" | "CONVERTED" | "LOST";

export interface Lead {
    id: string;
    fullName: string;
    phone: string;
    email?: string | null;
    note?: string | null;
    preferredDate?: string | null;
    status: LeadStatus;
    contactAttempts: number;
    contactNote?: string | null;
    contactedAt?: string | null;
    createdAt: string;
    vehicle?: { id: string; name: string; licensePlate: string } | null;
    branch?: { id: string; name: string } | null;
    customer?: { id: string; fullName: string } | null;
}

export interface LeadList {
    items: Lead[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    counts: Record<LeadStatus, number>;
}

export interface CreateLeadInput {
    fullName: string;
    phone: string;
    email?: string;
    note?: string;
    preferredDate?: string;
    vehicleId?: string;
    /** Honeypot, must stay empty. */
    website?: string;
}

const unwrap = (res: any) => res?.data ?? res;

export const leadService = {
    // POST /leads (public): answers {ok:true} only
    async submit(input: CreateLeadInput): Promise<{ ok: boolean }> {
        return unwrap(await api.post(`/leads`, input));
    },

    // GET /leads (staff): employees only see their branch plus leads without a branch
    async list(params: { status?: string; search?: string; page?: number; limit?: number } = {}): Promise<LeadList> {
        const qs = new URLSearchParams();
        for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") qs.set(k, String(v));
        return unwrap(await api.get(`/leads${qs.size ? `?${qs}` : ""}`));
    },

    async update(id: string, body: { status?: "CONTACTED" | "LOST"; contactNote?: string }): Promise<Lead> {
        return unwrap(await api.patch(`/leads/${id}`, body));
    },

    async convert(id: string): Promise<{ lead: Lead; customer: { id: string; fullName: string }; existed: boolean }> {
        return unwrap(await api.post(`/leads/${id}/convert`, {}));
    },
};
