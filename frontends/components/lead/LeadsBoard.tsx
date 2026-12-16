"use client";

import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Phone, UserPlus, XCircle, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { useDebounce } from "@/hooks/ui/use-debounce";
import { Lead, LeadStatus, leadService } from "@/services/lead.service";

const TABS: { key: LeadStatus | "OPEN"; label: string; statuses: string }[] = [
    { key: "OPEN", label: "Cần gọi", statuses: "NEW,CONTACTED" },
    { key: "NEW", label: "Mới", statuses: "NEW" },
    { key: "CONTACTED", label: "Đã gọi", statuses: "CONTACTED" },
    { key: "CONVERTED", label: "Thành khách", statuses: "CONVERTED" },
    { key: "LOST", label: "Không thành", statuses: "LOST" },
];

const STATUS_BADGE: Record<LeadStatus, { text: string; cls: string }> = {
    NEW: { text: "Mới", cls: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30" },
    CONTACTED: { text: "Đã gọi", cls: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
    CONVERTED: { text: "Thành khách", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
    LOST: { text: "Không thành", cls: "bg-slate-500/15 text-slate-300 border-slate-500/30" },
};

const PAGE_SIZE = 20;

const fmtTime = (d?: string | null) =>
    d ? new Date(d).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "";
const fmtDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString("vi-VN") : "");
const fmtPhone = (p: string) => p.replace(/^(\d{4})(\d{3})(\d{3})$/, "$1 $2 $3");
const errText = (e: any) => (Array.isArray(e?.message) ? e.message[0] : e?.message) || "Thao tác thất bại";

/** Call queue for "call me back" requests. Shared by /admin/leads and /employee/leads. */
export default function LeadsBoard({ customersHref }: { customersHref: string }) {
    const qc = useQueryClient();
    const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("OPEN");
    const [search, setSearch] = useState("");
    const debounced = useDebounce(search, 400) as string;
    const [page, setPage] = useState(1);

    const statuses = TABS.find((t) => t.key === tab)!.statuses;
    const { data, isLoading, isError, isFetching } = useQuery({
        queryKey: ["leads", statuses, debounced, page],
        queryFn: () => leadService.list({ status: statuses, search: debounced.trim(), page, limit: PAGE_SIZE }),
        placeholderData: keepPreviousData,
    });

    const refresh = () => qc.invalidateQueries({ queryKey: ["leads"] });
    const counts = data?.counts;
    const tabCount = (key: string) =>
        !counts ? null : key === "OPEN" ? counts.NEW + counts.CONTACTED : counts[key as LeadStatus];

    return (
        <div className="min-h-screen bg-slate-950/90 p-3 text-gray-100 sm:p-4 md:p-6">
            <div className="mx-auto max-w-6xl">
                <div className="mb-5">
                    <h1 className="text-2xl font-bold tracking-tight text-slate-100 sm:text-3xl">Yêu cầu tư vấn</h1>
                    <p className="mt-1 text-sm text-slate-400">
                        Khách chưa có tài khoản để lại số điện thoại. Gọi lại, ghi kết quả, rồi tạo hồ sơ khách hàng khi họ đồng ý thuê.
                    </p>
                </div>

                <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                    <div className="flex flex-wrap gap-2" role="tablist">
                        {TABS.map((t) => {
                            const n = tabCount(t.key);
                            const active = t.key === tab;
                            return (
                                <button key={t.key} role="tab" aria-selected={active}
                                    onClick={() => { setTab(t.key); setPage(1); }}
                                    className={`rounded-lg border px-3 py-1.5 text-sm transition-colors ${active
                                        ? "border-cyan-500 bg-cyan-600 text-white"
                                        : "border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-500"}`}>
                                    {t.label}
                                    {n !== null && <span className={`ml-1.5 tabular-nums ${active ? "text-white/80" : "text-slate-500"}`}>{n}</span>}
                                </button>
                            );
                        })}
                    </div>
                    <input type="search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                        placeholder="Số điện thoại hoặc tên"
                        className="input-dark w-full rounded-lg px-3 py-2 text-sm md:w-72" />
                </div>

                {isLoading ? (
                    <p className="py-12 text-center text-slate-400">Đang tải...</p>
                ) : isError ? (
                    <p className="rounded-xl border border-red-700 bg-red-900/20 py-12 text-center text-red-400">Không tải được danh sách yêu cầu.</p>
                ) : !data?.items.length ? (
                    <p className="rounded-xl border border-dashed border-slate-700 bg-slate-900/60 py-12 text-center text-slate-400">
                        {tab === "OPEN" ? "Không còn ai chờ gọi lại." : "Chưa có yêu cầu nào ở mục này."}
                    </p>
                ) : (
                    <ul className={`space-y-3 ${isFetching ? "opacity-70" : ""}`}>
                        {data.items.map((lead) => (
                            <LeadRow key={lead.id} lead={lead} onChanged={refresh} customersHref={customersHref} />
                        ))}
                    </ul>
                )}

                {data && data.totalPages > 1 && (
                    <div className="mt-5 flex items-center justify-center gap-3 text-sm">
                        <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}
                            className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-300 disabled:opacity-40">Trước</button>
                        <span className="tabular-nums text-slate-400">{page} / {data.totalPages}</span>
                        <button disabled={page >= data.totalPages} onClick={() => setPage((p) => p + 1)}
                            className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-300 disabled:opacity-40">Sau</button>
                    </div>
                )}
            </div>
        </div>
    );
}

function LeadRow({ lead, onChanged, customersHref }: { lead: Lead; onChanged: () => void; customersHref: string }) {
    const [note, setNote] = useState(lead.contactNote ?? "");
    const [editing, setEditing] = useState(false);
    const open = lead.status === "NEW" || lead.status === "CONTACTED";
    const badge = STATUS_BADGE[lead.status];

    const update = useMutation({
        mutationFn: (status: "CONTACTED" | "LOST") => leadService.update(lead.id, { status, contactNote: note }),
        onSuccess: (_, status) => {
            toast.success(status === "CONTACTED" ? "Đã ghi nhận cuộc gọi" : "Đã đánh dấu không thành");
            setEditing(false);
            onChanged();
        },
        onError: (e) => toast.error(errText(e)),
    });
    const convert = useMutation({
        mutationFn: () => leadService.convert(lead.id),
        onSuccess: (r) => {
            toast.success(r.existed ? `Đã gắn với khách hàng có sẵn: ${r.customer.fullName}` : `Đã tạo khách hàng ${r.customer.fullName}`);
            onChanged();
        },
        onError: (e) => toast.error(errText(e)),
    });
    const busy = update.isPending || convert.isPending;

    return (
        <li className="rounded-xl border border-slate-700 bg-slate-900/70 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-slate-100">{lead.fullName}</h3>
                        <span className={`rounded border px-2 py-0.5 text-xs ${badge.cls}`}>{badge.text}</span>
                        {lead.contactAttempts > 0 && (
                            <span className="text-xs text-slate-400">đã gọi {lead.contactAttempts} lần</span>
                        )}
                    </div>
                    <a href={`tel:${lead.phone}`}
                        className="mt-1 inline-flex items-center gap-1.5 font-medium tabular-nums text-cyan-300 hover:underline">
                        <Phone className="h-4 w-4" aria-hidden /> {fmtPhone(lead.phone)}
                    </a>
                    <dl className="mt-2 grid gap-x-4 gap-y-1 text-sm text-slate-400 sm:grid-cols-2">
                        <div><dt className="inline">Gửi lúc: </dt><dd className="inline text-slate-300">{fmtTime(lead.createdAt)}</dd></div>
                        {lead.vehicle && (
                            <div><dt className="inline">Xe: </dt><dd className="inline text-slate-300">{lead.vehicle.name} · {lead.vehicle.licensePlate}</dd></div>
                        )}
                        <div><dt className="inline">Chi nhánh: </dt><dd className="inline text-slate-300">{lead.branch?.name ?? "Chưa chọn xe"}</dd></div>
                        {lead.preferredDate && (
                            <div><dt className="inline">Muốn nhận xe: </dt><dd className="inline text-slate-300">{fmtDate(lead.preferredDate)}</dd></div>
                        )}
                    </dl>
                    {lead.note && <p className="mt-2 whitespace-pre-line text-sm text-slate-300">“{lead.note}”</p>}
                    {lead.contactNote && !editing && (
                        <p className="mt-2 text-sm text-slate-400">Ghi chú cuộc gọi: <span className="text-slate-300">{lead.contactNote}</span></p>
                    )}
                    {lead.customer && (
                        <a href={customersHref}
                            className="mt-2 inline-flex items-center gap-1.5 text-sm text-emerald-300 hover:underline">
                            <CheckCircle2 className="h-4 w-4" aria-hidden /> Đã có hồ sơ: {lead.customer.fullName}
                        </a>
                    )}
                </div>

                {open && (
                    <div className="flex shrink-0 flex-wrap gap-2 sm:flex-col sm:items-stretch">
                        <button disabled={busy} onClick={() => setEditing((v) => !v)}
                            className="rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-700 disabled:opacity-50">
                            Ghi kết quả gọi
                        </button>
                        <button disabled={busy} onClick={() => convert.mutate()}
                            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
                            <UserPlus className="h-4 w-4" aria-hidden /> Tạo khách hàng
                        </button>
                    </div>
                )}
            </div>

            {open && editing && (
                <div className="mt-3 border-t border-slate-700 pt-3">
                    <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000}
                        placeholder="Khách nói gì? Hẹn gọi lại lúc nào?" className="input-dark w-full rounded-lg px-3 py-2 text-sm" autoFocus />
                    <div className="mt-2 flex flex-wrap gap-2">
                        <button disabled={busy} onClick={() => update.mutate("CONTACTED")}
                            className="rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-700 disabled:opacity-50">
                            Đã gọi
                        </button>
                        <button disabled={busy} onClick={() => update.mutate("LOST")}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 px-3 py-1.5 text-sm text-slate-300 hover:border-red-500 hover:text-red-300 disabled:opacity-50">
                            <XCircle className="h-4 w-4" aria-hidden /> Không thành
                        </button>
                        <button onClick={() => setEditing(false)} className="px-3 py-1.5 text-sm text-slate-400 hover:text-slate-200">Hủy</button>
                    </div>
                </div>
            )}
        </li>
    );
}
