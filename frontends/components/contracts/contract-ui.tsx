import type { ContractStatus } from "@/services/contract.service";

export const CONTRACT_STATUS: Record<ContractStatus, { label: string; className: string; hint: string }> = {
    DRAFT: {
        label: "Chờ ký",
        className: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
        hint: "Đã lập, chưa có chữ ký của hai bên",
    },
    SIGNED: {
        label: "Đã ký",
        className: "bg-cyan-500/15 text-cyan-300 ring-cyan-500/30",
        hint: "Hai bên đã ký, đang thực hiện",
    },
    COMPLETED: {
        label: "Hoàn thành",
        className: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
        hint: "Đã trả xe và thanh toán xong",
    },
    CANCELLED: {
        label: "Đã hủy",
        className: "bg-rose-500/15 text-rose-300 ring-rose-500/30",
        hint: "Đơn đặt xe đã hủy",
    },
};

export const CONTRACT_STATUS_ORDER: ContractStatus[] = ["DRAFT", "SIGNED", "COMPLETED", "CANCELLED"];

export function ContractStatusBadge({ status }: { status: string }) {
    const s = CONTRACT_STATUS[status as ContractStatus];
    return (
        <span
            title={s?.hint}
            className={`inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${
                s?.className ?? "bg-slate-500/15 text-slate-300 ring-slate-500/30"
            }`}
        >
            {s?.label ?? status}
        </span>
    );
}

export const vnd = (n?: number | null) => `${Math.round(n ?? 0).toLocaleString("vi-VN")} đ`;

export const fmtDate = (d?: string | Date | null) =>
    d ? new Date(d).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—";

export const fmtDateTime = (d?: string | Date | null) =>
    d
        ? new Date(d).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" })
        : "—";

/** Started days are charged in full, same as the backend price. */
export const rentalDays = (from?: string | Date | null, to?: string | Date | null) =>
    from && to ? Math.max(1, Math.ceil((new Date(to).getTime() - new Date(from).getTime()) / 86_400_000)) : 0;
