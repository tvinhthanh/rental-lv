"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, FileText, Search } from "lucide-react";
import type { ContractListParams, ContractListResult, ContractStatus } from "@/services/contract.service";
import { apiErrorMessage } from "@/services/contract.service";
import { CONTRACT_STATUS, CONTRACT_STATUS_ORDER, ContractStatusBadge, fmtDate, vnd } from "./contract-ui";

type Props = {
    title: string;
    subtitle?: ReactNode;
    /** Loads one page; null while its inputs (e.g. the employee's branch) are not known yet. */
    fetcher: ((p: ContractListParams) => Promise<ContractListResult>) | null;
    onOpen: (contract: any) => void;
    showBranch?: boolean;
    /** Extra filter controls (admin: branch select). */
    toolbar?: ReactNode;
    /** Bump to reload the current page (after an edit in the detail view). */
    reloadKey?: number;
    actions?: ReactNode;
};

const PAGE_SIZE = 15;

export default function ContractList({ title, subtitle, fetcher, onOpen, showBranch, toolbar, reloadKey = 0, actions }: Props) {
    const [status, setStatus] = useState<ContractStatus | "">("");
    const [searchInput, setSearchInput] = useState("");
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);
    const [data, setData] = useState<ContractListResult | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    // Search after the user pauses typing.
    useEffect(() => {
        const t = setTimeout(() => {
            setSearch(searchInput.trim());
            setPage(1);
        }, 350);
        return () => clearTimeout(t);
    }, [searchInput]);

    const load = useCallback(async () => {
        if (!fetcher) return;
        setLoading(true);
        setError(null);
        try {
            setData(await fetcher({ status, search, page, limit: PAGE_SIZE }));
        } catch (e) {
            setError(apiErrorMessage(e, "Không tải được danh sách hợp đồng"));
        } finally {
            setLoading(false);
        }
    }, [fetcher, status, search, page]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- data loading
        load();
    }, [load, reloadKey]);

    const counts = data?.counts;
    const all = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : 0;
    const pages = data ? Math.max(1, Math.ceil(data.total / (data.limit || PAGE_SIZE))) : 1;
    const tabs: { key: ContractStatus | ""; label: string; count?: number }[] = [
        { key: "", label: "Tất cả", count: all },
        ...CONTRACT_STATUS_ORDER.map((s) => ({ key: s, label: CONTRACT_STATUS[s].label, count: counts?.[s] })),
    ];

    return (
        <div className="mx-auto max-w-7xl px-4 py-6 text-slate-200 sm:px-6">
            <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-white">{title}</h1>
                    {subtitle && <p className="mt-1 text-sm text-slate-400">{subtitle}</p>}
                </div>
                {actions}
            </header>

            <div className="mb-4 flex flex-wrap items-center gap-3">
                <div className="relative min-w-[240px] flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <input
                        type="search"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        placeholder="Số hợp đồng, mã đơn, tên hoặc SĐT khách, xe, biển số"
                        aria-label="Tìm hợp đồng"
                        className="has-leading-icon w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pl-9 pr-3 text-sm text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                    />
                </div>
                {toolbar}
            </div>

            <div role="tablist" aria-label="Lọc theo trạng thái" className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-800">
                {tabs.map((t) => {
                    const active = status === t.key;
                    return (
                        <button
                            key={t.key || "all"}
                            role="tab"
                            aria-selected={active}
                            onClick={() => {
                                setStatus(t.key);
                                setPage(1);
                            }}
                            className={`-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                                active ? "border-cyan-400 text-white" : "border-transparent text-slate-400 hover:text-slate-200"
                            }`}
                        >
                            {t.label}
                            {t.count !== undefined && (
                                <span className={`rounded px-1.5 text-xs tabular-nums ${active ? "bg-cyan-500/20 text-cyan-200" : "bg-slate-800 text-slate-400"}`}>
                                    {t.count}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>

            {error ? (
                <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-sm text-rose-200">
                    {error}{" "}
                    <button onClick={load} className="ml-2 bg-transparent underline underline-offset-2">
                        Thử lại
                    </button>
                </div>
            ) : loading && !data ? (
                <div className="space-y-2" aria-busy="true">
                    {Array.from({ length: 6 }).map((_, i) => (
                        <div key={i} className="h-14 animate-pulse rounded-lg bg-slate-900" />
                    ))}
                </div>
            ) : !data?.items.length ? (
                <div className="rounded-xl border border-dashed border-slate-700 py-14 text-center">
                    <FileText className="mx-auto mb-3 h-10 w-10 text-slate-600" />
                    <p className="text-slate-300">{search || status ? "Không có hợp đồng nào khớp bộ lọc." : "Chưa có hợp đồng nào."}</p>
                    {!search && !status && <p className="mt-1 text-sm text-slate-500">Hợp đồng được lập từ đơn đặt xe đã xác nhận.</p>}
                </div>
            ) : (
                <div className={`overflow-hidden rounded-xl border border-slate-800 transition-opacity ${loading ? "opacity-60" : ""}`}>
                    {/* Wide screens: table */}
                    <table className="hidden w-full text-left text-sm md:table">
                        <thead className="bg-slate-900/80 text-xs uppercase tracking-wide text-slate-500">
                            <tr>
                                <th className="px-4 py-3 font-medium">Số hợp đồng</th>
                                <th className="px-4 py-3 font-medium">Khách hàng</th>
                                <th className="px-4 py-3 font-medium">Xe</th>
                                <th className="px-4 py-3 font-medium">Thời hạn thuê</th>
                                {showBranch && <th className="px-4 py-3 font-medium">Chi nhánh</th>}
                                <th className="px-4 py-3 text-right font-medium">Giá trị</th>
                                <th className="px-4 py-3 font-medium">Trạng thái</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800">
                            {data.items.map((c) => (
                                <tr
                                    key={c.id}
                                    tabIndex={0}
                                    onClick={() => onOpen(c)}
                                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen(c))}
                                    className="cursor-pointer bg-slate-950/40 hover:bg-slate-900 focus:bg-slate-900 focus:outline-none"
                                >
                                    <td className="px-4 py-3">
                                        <p className="whitespace-nowrap font-mono text-[13px] font-semibold text-slate-100">{c.contractNo}</p>
                                        <p className="whitespace-nowrap text-xs text-slate-500">Đơn {c.booking?.bookingCode ?? "—"}</p>
                                    </td>
                                    <td className="px-4 py-3">
                                        <p className="text-slate-200">{c.booking?.customer?.fullName ?? "—"}</p>
                                        <p className="text-xs text-slate-500">{c.booking?.customer?.phone ?? ""}</p>
                                    </td>
                                    <td className="px-4 py-3">
                                        <p className="text-slate-200">{c.booking?.vehicle?.name ?? "—"}</p>
                                        <p className="font-mono text-xs text-slate-500">{c.booking?.vehicle?.licensePlate ?? ""}</p>
                                    </td>
                                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-300">
                                        {fmtDate(c.startDate)} – {fmtDate(c.endDate)}
                                    </td>
                                    {showBranch && <td className="px-4 py-3 text-slate-400">{c.booking?.branch?.name ?? "—"}</td>}
                                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-100">{vnd(c.totalAmount)}</td>
                                    <td className="px-4 py-3">
                                        <ContractStatusBadge status={c.status} />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>

                    {/* Phones: stacked rows */}
                    <ul className="divide-y divide-slate-800 md:hidden">
                        {data.items.map((c) => (
                            <li key={c.id}>
                                <button onClick={() => onOpen(c)} className="w-full bg-slate-950/40 px-4 py-3 text-left text-slate-200 hover:bg-slate-900">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-mono text-[13px] font-semibold text-slate-100">{c.contractNo}</span>
                                        <ContractStatusBadge status={c.status} />
                                    </div>
                                    <p className="mt-1 text-sm text-slate-300">
                                        {c.booking?.customer?.fullName ?? "—"} · {c.booking?.vehicle?.licensePlate ?? ""}
                                    </p>
                                    <p className="mt-0.5 flex justify-between text-xs text-slate-500">
                                        <span>
                                            {fmtDate(c.startDate)} – {fmtDate(c.endDate)}
                                        </span>
                                        <span className="tabular-nums text-slate-300">{vnd(c.totalAmount)}</span>
                                    </p>
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {data && data.total > 0 && (
                <nav className="mt-4 flex items-center justify-between text-sm text-slate-400" aria-label="Phân trang">
                    <span>
                        {(data.page - 1) * data.limit + 1}–{Math.min(data.page * data.limit, data.total)} / {data.total} hợp đồng
                    </span>
                    <div className="flex items-center gap-1">
                        <button
                            onClick={() => setPage((p) => Math.max(1, p - 1))}
                            disabled={page <= 1}
                            aria-label="Trang trước"
                            className="rounded-md p-1.5 hover:bg-slate-800 disabled:opacity-30"
                        >
                            <ChevronLeft className="h-4 w-4" />
                        </button>
                        <span className="px-2 tabular-nums">
                            {page}/{pages}
                        </span>
                        <button
                            onClick={() => setPage((p) => Math.min(pages, p + 1))}
                            disabled={page >= pages}
                            aria-label="Trang sau"
                            className="rounded-md p-1.5 hover:bg-slate-800 disabled:opacity-30"
                        >
                            <ChevronRight className="h-4 w-4" />
                        </button>
                    </div>
                </nav>
            )}
        </div>
    );
}
