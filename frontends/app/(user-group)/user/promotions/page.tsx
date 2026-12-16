"use client";

// Brought over from the customcore branch (tag archive/customcore), adapted to main:
// only promotions that are active today, readable in light and dark mode.

import { useEffect, useState } from "react";
import Link from "next/link";
import { TicketPercent, CalendarRange, Copy, Check, X } from "lucide-react";
import { promotionService } from "@/services/promotion.service";

interface Promotion {
    id: string;
    code: string;
    name: string;
    description?: string | null;
    discountPercent?: number | null;
    discountAmount?: number | null;
    usageLimit?: number | null;
    usedCount?: number;
    startDate?: string | null;
    endDate?: string | null;
}

const fmtDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString("vi-VN") : null);

function discountLabel(p: Promotion) {
    if (p.discountPercent) return `-${p.discountPercent}%`;
    if (p.discountAmount) return `-${p.discountAmount.toLocaleString("vi-VN")} đ`;
    return null;
}

function validity(p: Promotion) {
    const from = fmtDate(p.startDate);
    const to = fmtDate(p.endDate);
    if (from && to) return `${from} – ${to}`;
    if (to) return `Đến ${to}`;
    if (from) return `Từ ${from}`;
    return "Không giới hạn thời gian";
}

export default function UserPromotionsPage() {
    const [promotions, setPromotions] = useState<Promotion[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [selected, setSelected] = useState<Promotion | null>(null);
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                // active=true: status ACTIVE and today within start/end on the server
                const res: any = await promotionService.list({ active: "true", limit: 50 });
                const items: Promotion[] = Array.isArray(res) ? res : res?.items ?? res?.data ?? [];
                const left = items.filter((p) => !p.usageLimit || (p.usedCount ?? 0) < p.usageLimit);
                if (!cancelled) setPromotions(left);
            } catch (err: any) {
                if (!cancelled) setError(err?.message || "Không tải được khuyến mãi");
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, []);

    useEffect(() => {
        if (!selected) return;
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSelected(null);
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [selected]);

    async function copy(code: string) {
        try {
            await navigator.clipboard.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch {
            /* clipboard blocked: the code stays visible to copy by hand */
        }
    }

    return (
        <div className="min-h-screen bg-[#0b1424] text-white">
            <div className="mx-auto max-w-6xl space-y-8 px-4 py-14">
                <header className="space-y-2">
                    <h1 className="text-3xl font-bold sm:text-4xl">Khuyến mãi đang áp dụng</h1>
                    <p className="text-gray-300">Nhập mã ở bước thanh toán khi đặt xe để được giảm giá.</p>
                </header>

                {error && (
                    <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-red-300" role="alert">{error}</p>
                )}

                {loading ? (
                    <p className="text-gray-400">Đang tải khuyến mãi...</p>
                ) : promotions.length === 0 && !error ? (
                    <div className="rounded-xl border border-white/10 bg-gray-900/60 p-10 text-center text-gray-300">
                        Hiện chưa có khuyến mãi nào. <Link href="/user/cars" className="text-cyan-400 hover:underline">Xem xe cho thuê</Link>
                    </div>
                ) : (
                    <ul className="grid grid-cols-1 gap-5 md:grid-cols-2">
                        {promotions.map((p) => (
                            <li key={p.id}>
                                <button type="button" onClick={() => { setSelected(p); setCopied(false); }}
                                    className="w-full rounded-xl border border-white/10 bg-gray-900/60 p-5 text-left transition-colors hover:border-cyan-500/50">
                                    <div className="flex items-start justify-between gap-4">
                                        <div className="min-w-0 space-y-2">
                                            <span className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-sm text-cyan-300">
                                                <TicketPercent className="h-4 w-4" aria-hidden /> {p.code}
                                            </span>
                                            <h2 className="text-xl font-semibold">{p.name}</h2>
                                            {p.description && <p className="line-clamp-2 text-sm text-gray-300">{p.description}</p>}
                                        </div>
                                        {discountLabel(p) && (
                                            <p className="shrink-0 text-2xl font-bold tabular-nums text-emerald-400">{discountLabel(p)}</p>
                                        )}
                                    </div>
                                    <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-400">
                                        <span className="inline-flex items-center gap-1.5"><CalendarRange className="h-4 w-4" aria-hidden /> {validity(p)}</span>
                                        {p.usageLimit ? <span>Còn {p.usageLimit - (p.usedCount ?? 0)} lượt</span> : null}
                                    </div>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            {selected && (
                <div className="fixed inset-0 z-[999] flex items-center justify-center bg-black/60 px-4" onClick={() => setSelected(null)}>
                    <div role="dialog" aria-modal="true" aria-labelledby="promo-title"
                        className="w-full max-w-lg rounded-xl border border-white/10 bg-gray-900 p-6" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-start justify-between gap-4">
                            <div>
                                <p className="text-sm text-gray-400">Mã ưu đãi</p>
                                <h2 id="promo-title" className="font-mono text-3xl font-bold text-white">{selected.code}</h2>
                                <p className="mt-1 text-gray-300">{selected.name}</p>
                            </div>
                            <button onClick={() => setSelected(null)} aria-label="Đóng" className="rounded-lg p-1 text-gray-400 hover:text-white">
                                <X className="h-5 w-5" />
                            </button>
                        </div>
                        {selected.description && <p className="mt-4 text-sm text-gray-300">{selected.description}</p>}
                        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                            <div><dt className="text-gray-400">Mức giảm</dt><dd className="font-semibold text-emerald-400">{discountLabel(selected) ?? "—"}</dd></div>
                            <div><dt className="text-gray-400">Thời gian</dt><dd className="text-gray-200">{validity(selected)}</dd></div>
                        </dl>
                        <div className="mt-6 flex flex-wrap justify-end gap-2">
                            <Link href="/user/cars" className="rounded-lg border border-white/15 px-4 py-2 text-sm text-gray-200 hover:border-white/30">Chọn xe</Link>
                            <button onClick={() => copy(selected.code)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-700">
                                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                                {copied ? "Đã sao chép" : "Sao chép mã"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
