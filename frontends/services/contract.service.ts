import { APIRequest } from "@/lib/api";

const api = new APIRequest();

export type ContractStatus = "DRAFT" | "SIGNED" | "COMPLETED" | "CANCELLED";

export type ContractListParams = {
    status?: ContractStatus | "";
    search?: string;
    branchId?: string;
    page?: number;
    limit?: number;
};

export type ContractListResult = {
    items: any[];
    total: number;
    page: number;
    limit: number;
    counts: Record<ContractStatus, number>;
};

function qs(params: ContractListParams) {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
    }
    const s = p.toString();
    return s ? `?${s}` : "";
}

/** Backend errors arrive as { message: string | string[] }. */
export function apiErrorMessage(e: any, fallback: string) {
    if (e instanceof TypeError) return "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.";
    const m = e?.message;
    if (Array.isArray(m)) return m.join(", ");
    if (typeof m === "string" && m && !m.startsWith("HTTP")) return m;
    return fallback;
}

export const contractService = {
    /** Admin: every branch. */
    list: (params: ContractListParams = {}): Promise<ContractListResult> => api.get(`/contracts${qs(params)}`),
    byBranch: (branchId: string, params: ContractListParams = {}): Promise<ContractListResult> =>
        api.get(`/contracts/branch/${branchId}${qs(params)}`),
    get: (id: string) => api.get(`/contracts/${id}`),
    byBooking: (bookingId: string) => api.get(`/contracts/booking/${bookingId}`),
    defaults: (): Promise<{ terms: string; depositPercent: number; company: { name: string } }> => api.get("/contracts/defaults"),
    create: (data: { bookingId: string; depositAmount?: number; terms?: string; notes?: string }) => api.post("/contracts", data),
    update: (id: string, data: { depositAmount?: number; terms?: string; notes?: string }) => api.put(`/contracts/${id}`, data),
    sign: (id: string, data: { customerSignature: string; employeeSignature: string; signedBy: string }) =>
        api.patch(`/contracts/${id}/sign`, data),
    regeneratePdf: (id: string) => api.post(`/contracts/${id}/pdf`, {}),
    remove: (id: string) => api.delete(`/contracts/${id}`),
    /** Customer: contract summary of one of their bookings (null when there is none yet). */
    mine: (bookingId: string) => api.get(`/contracts/mine/booking/${bookingId}`),
};

/** The PDF needs the auth header, so it is fetched as a blob instead of linked directly. */
async function fetchPdf(path: string) {
    const base = process.env.NEXT_PUBLIC_API_ENDPOINT || "";
    const token = typeof window !== "undefined" ? localStorage.getItem("accessToken") : "";
    const res = await fetch(`${base}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: "no-store" });
    if (!res.ok) {
        let message = "Không tải được file PDF hợp đồng";
        try {
            message = apiErrorMessage(await res.json(), message);
        } catch {
            /* not JSON */
        }
        throw new Error(message);
    }
    return res.blob();
}

export async function openContractPdf(path: string, fileName: string, mode: "view" | "download") {
    // Open the tab before the await so the browser does not treat it as a pop-up.
    const tab = mode === "view" ? window.open("", "_blank") : null;
    try {
        const blob = await fetchPdf(path);
        const url = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
        if (tab) {
            tab.location.href = url;
        } else {
            const a = document.createElement("a");
            a.href = url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            a.remove();
        }
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
        tab?.close();
        throw e;
    }
}

export const contractPdfPath = (id: string) => `/contracts/${id}/pdf`;
export const myContractPdfPath = (bookingId: string) => `/contracts/mine/booking/${bookingId}/pdf`;
