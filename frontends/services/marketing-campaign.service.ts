import { toQueryString } from "@/lib/query-string";
import { APIRequest } from "@/lib/api";
const api = new APIRequest();

export const marketingCampaignService = {
    list: (params?: Record<string, any>) => {
        const qs = toQueryString(params);
        return api.get(`/marketing-campaigns${qs}`);
    },
    get: (id: string) => api.get(`/marketing-campaigns/${id}`),
    create: (data: any) => api.post("/marketing-campaigns", data),
    update: (id: string, data: any) => api.put(`/marketing-campaigns/${id}`, data),
    delete: (id: string) => api.delete(`/marketing-campaigns/${id}`),
    /** Sends the campaign now (once; the server refuses a second run). */
    execute: (id: string) => api.post(`/marketing-campaigns/${id}/execute`),
};

