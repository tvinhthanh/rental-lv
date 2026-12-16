import { toQueryString } from "@/lib/query-string";
import { APIRequest } from "@/lib/api";
const api = new APIRequest();

export const customerService = {
    // GET /customers/branch/:branchId: customers who booked at the branch, with count/spend/last booking there
    getByBranch(branchId: string, params?: { page?: number; limit?: number }) {
        const qs = toQueryString(params);
        return api.get(`/customers/branch/${branchId}${qs}`);
    },
    getAll(params?: Record<string, any>) {
        const qs = toQueryString(params);
        return api.get(`/customers${qs}`);
    },
    get: (id: string) => api.get(`/customers/${id}`),
    create: (data: any) => api.post("/customers", data),
    update: (id: string, data: any) => api.put(`/customers/${id}`, data),
    delete: (id: string) => api.delete(`/customers/${id}`),
    getByUserId: (userId: string) => api.get(`/customers/user/${userId}`),
    upgradeMembership: (id: string, membershipTier: string) => 
        api.patch(`/customers/${id}/membership`, { membershipTier }),
};
