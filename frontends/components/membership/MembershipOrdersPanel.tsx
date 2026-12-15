"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { membershipService, type MembershipOrder } from "@/services/membership.service";

const formatVND = (n: number) => `${Math.round(n).toLocaleString("vi-VN")} đ`;
const formatDate = (d?: string | null) => (d ? new Date(d).toLocaleString("vi-VN") : "—");
const STATUS_LABEL: Record<MembershipOrder["status"], string> = { PENDING: "Chờ thanh toán", PAID: "Đã thanh toán", CANCELLED: "Đã huỷ" };
const STATUS_STYLE: Record<MembershipOrder["status"], string> = {
    PENDING: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    PAID: "bg-green-500/15 text-green-400 border-green-500/30",
    CANCELLED: "bg-slate-500/15 text-slate-400 border-slate-500/30",
};

/** Staff view of membership orders: confirm counter (cash) payments, cancel stale orders. */
export default function MembershipOrdersPanel() {
    const [status, setStatus] = useState<string>("PENDING");
    const [busy, setBusy] = useState<string | null>(null);
    const queryClient = useQueryClient();
    const { data, isLoading, isError } = useQuery({
        queryKey: ["membership", "orders", status],
        queryFn: () => membershipService.orders({ status: status || undefined, limit: 100 }),
    });

    const act = async (id: string, kind: "confirm" | "cancel") => {
        if (kind === "confirm" && !confirm("Xác nhận khách đã thanh toán tại quầy và kích hoạt gói?")) return;
        setBusy(id);
        try {
            await (kind === "confirm" ? membershipService.confirm(id) : membershipService.cancel(id));
            toast.success(kind === "confirm" ? "Đã kích hoạt gói" : "Đã huỷ đơn");
            queryClient.invalidateQueries({ queryKey: ["membership", "orders"] });
        } catch (e: any) {
            toast.error(String(e?.message || "Thao tác thất bại"));
        } finally {
            setBusy(null);
        }
    };

    const items = data?.items ?? [];

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-2xl font-bold text-white">Đơn mua gói thành viên</h1>
                <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Lọc trạng thái" className="w-48">
                    <option value="PENDING">Chờ thanh toán</option>
                    <option value="PAID">Đã thanh toán</option>
                    <option value="CANCELLED">Đã huỷ</option>
                    <option value="">Tất cả</option>
                </select>
            </div>

            {isLoading ? (
                <p className="text-slate-400">Đang tải…</p>
            ) : isError ? (
                <p className="text-red-400">Không tải được danh sách đơn.</p>
            ) : items.length === 0 ? (
                <p className="text-slate-400">Không có đơn nào.</p>
            ) : (
                <div className="overflow-x-auto">
                    <table>
                        <thead>
                            <tr>
                                <th className="text-left">Mã đơn</th>
                                <th className="text-left">Khách hàng</th>
                                <th className="text-left">Gói</th>
                                <th className="text-right">Số tiền</th>
                                <th className="text-left">Hình thức</th>
                                <th className="text-left">Trạng thái</th>
                                <th className="text-left">Hiệu lực</th>
                                <th />
                            </tr>
                        </thead>
                        <tbody>
                            {items.map((o) => (
                                <tr key={o.id}>
                                    <td className="font-mono">{o.orderNo}</td>
                                    <td>
                                        {o.customer?.fullName ?? o.customerId}
                                        {o.customer?.phone && <div className="text-xs text-slate-400">{o.customer.phone}</div>}
                                    </td>
                                    <td>{o.tier} · {o.months} tháng</td>
                                    <td className="text-right">{formatVND(o.amount)}</td>
                                    <td>{o.method === "CASH" ? "Tại quầy" : "Thẻ (Stripe)"}</td>
                                    <td>
                                        <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[o.status]}`}>{STATUS_LABEL[o.status]}</span>
                                    </td>
                                    <td className="text-xs">{o.status === "PAID" ? `${formatDate(o.startsAt)} → ${formatDate(o.expiresAt)}` : formatDate(o.createdAt)}</td>
                                    <td className="whitespace-nowrap text-right">
                                        {o.status === "PENDING" && (
                                            <div className="flex justify-end gap-2">
                                                {o.method === "CASH" && (
                                                    <button type="button" disabled={busy === o.id} onClick={() => act(o.id, "confirm")}>
                                                        Xác nhận đã thu
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    disabled={busy === o.id}
                                                    onClick={() => act(o.id, "cancel")}
                                                    className="bg-transparent border border-slate-600 rounded-md px-3 py-1 text-slate-300 hover:text-red-400"
                                                >
                                                    Huỷ
                                                </button>
                                            </div>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}
