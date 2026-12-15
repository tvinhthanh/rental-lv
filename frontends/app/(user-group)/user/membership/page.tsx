"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Crown, Star, Zap, Sparkles, Store, CreditCard, X, Loader2, Gift } from "lucide-react";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import StripePaymentButton from "@/components/payment/StripePaymentButton";
import { membershipService, type MembershipPlan, type PaidTier } from "@/services/membership.service";

const formatVND = (n: number) => `${Math.round(n).toLocaleString("vi-VN")} đ`;
const formatDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString("vi-VN") : "");

const TIER_STYLE: Record<string, { icon: typeof Star; color: string; border: string; text: string }> = {
    BASIC: { icon: Star, color: "from-blue-900/30 to-indigo-900/30", border: "border-blue-500/30", text: "text-blue-400" },
    PREMIUM: { icon: Zap, color: "from-purple-900/30 to-pink-900/30", border: "border-purple-500/30", text: "text-purple-400" },
    VIP: { icon: Crown, color: "from-amber-900/30 to-orange-900/30", border: "border-amber-500/30", text: "text-amber-400" },
};
const TIER_RANK: Record<string, number> = { BASIC: 0, PREMIUM: 1, VIP: 2 };

const BASIC_PLAN = {
    tier: "BASIC",
    name: "Gói Cơ Bản",
    features: ["Đặt xe cơ bản", "Tích điểm theo chương trình thân thiết", "Thanh toán tiền mặt hoặc thẻ"],
};

export default function MembershipPage() {
    const { data: user, isLoading: userLoading } = useCurrentUser();
    const queryClient = useQueryClient();
    const [selected, setSelected] = useState<MembershipPlan | null>(null);

    const plansQuery = useQuery({ queryKey: ["membership", "plans"], queryFn: membershipService.plans, staleTime: 10 * 60_000 });
    const meQuery = useQuery({ queryKey: ["membership", "me"], queryFn: membershipService.me, enabled: !!user });

    const me = meQuery.data;
    const currentTier = me?.active ? me.tier : "BASIC";
    const refresh = () => queryClient.invalidateQueries({ queryKey: ["membership", "me"] });

    if (userLoading || plansQuery.isLoading) {
        return (
            <div className="min-h-screen bg-slate-950/90 text-gray-100 flex items-center justify-center">
                <div className="h-10 w-10 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
            </div>
        );
    }

    if (plansQuery.isError) {
        return (
            <div className="min-h-screen bg-slate-950/90 flex items-center justify-center px-4">
                <p className="text-red-400">Không tải được danh sách gói. Vui lòng thử lại sau.</p>
            </div>
        );
    }

    const plans = plansQuery.data?.plans ?? [];
    const periods = plansQuery.data?.periods ?? [1];

    return (
        <div className="min-h-screen bg-slate-950/90 text-gray-100">
            <div className="mx-auto max-w-7xl px-4 py-8">
                <div className="mb-8 text-center">
                    <h1 className="text-4xl font-extrabold tracking-wide bg-gradient-to-r from-indigo-300 to-cyan-300 bg-clip-text text-transparent drop-shadow-md mb-2">
                        Gói Thành Viên
                    </h1>
                    <p className="text-slate-400 text-lg">Chọn gói phù hợp với nhu cầu của bạn</p>
                </div>

                {user && me && <CurrentStatus me={me} onChanged={refresh} />}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <PlanCard
                        tier="BASIC"
                        name={BASIC_PLAN.name}
                        priceLabel="Miễn phí"
                        features={BASIC_PLAN.features}
                        action={
                            currentTier === "BASIC" ? <CurrentBadge /> : <p className="mt-auto text-center text-sm text-slate-400">Gói mặc định khi gói trả phí hết hạn</p>
                        }
                    />
                    {plans.map((plan) => {
                        const isCurrent = currentTier === plan.tier;
                        const lower = TIER_RANK[plan.tier] < TIER_RANK[currentTier];
                        return (
                            <PlanCard
                                key={plan.tier}
                                tier={plan.tier}
                                name={plan.name}
                                popular={plan.tier === "PREMIUM"}
                                priceLabel={`${formatVND(plan.monthlyPrice)}/tháng`}
                                features={plan.features}
                                action={
                                    !user ? (
                                        <Link href="/login" className="mt-auto block w-full rounded-lg border border-cyan-500/40 py-3 text-center font-semibold text-cyan-400 hover:bg-cyan-500/10">
                                            Đăng nhập để mua gói
                                        </Link>
                                    ) : lower ? (
                                        <p className="mt-auto text-center text-sm text-slate-400">Bạn đang dùng gói cao hơn</p>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => setSelected(plan)}
                                            className="mt-auto w-full rounded-lg bg-gradient-to-r from-purple-600 to-pink-600 py-3 font-semibold text-white"
                                        >
                                            {isCurrent ? "Gia hạn gói" : "Mua gói"}
                                        </button>
                                    )
                                }
                            />
                        );
                    })}
                </div>

                <div className="mt-12 rounded-2xl border border-slate-700 bg-gradient-to-br from-slate-900/70 to-slate-800/70 p-8 shadow-xl">
                    <h2 className="text-2xl font-bold mb-6 text-center bg-gradient-to-r from-indigo-300 to-cyan-300 bg-clip-text text-transparent">
                        Gói trả phí và hạng tích điểm
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm text-slate-300">
                        <div className="rounded-xl bg-slate-800/50 border border-slate-700 p-4">
                            <h3 className="mb-2 text-base font-semibold text-white">Gói trả phí</h3>
                            Mua theo tháng. Giảm giá tự động trên giá thuê khi đặt xe trong thời gian gói còn hạn
                            (không cộng dồn với mã khuyến mãi — hệ thống áp mức có lợi hơn). Hết hạn sẽ về Gói Cơ Bản.
                        </div>
                        <div className="rounded-xl bg-slate-800/50 border border-slate-700 p-4">
                            <h3 className="mb-2 text-base font-semibold text-white">Hạng tích điểm</h3>
                            Tính theo điểm thưởng tích luỹ (Basic → Silver → Gold → VIP), không mua được và không ảnh
                            hưởng tới gói trả phí.
                        </div>
                    </div>
                </div>
            </div>

            {selected && (
                <CheckoutModal
                    plan={selected}
                    periods={periods}
                    onClose={() => setSelected(null)}
                    onDone={() => {
                        setSelected(null);
                        refresh();
                    }}
                />
            )}
        </div>
    );
}

function CurrentBadge() {
    return (
        <div className="w-full py-3 rounded-lg font-semibold mt-auto flex items-center justify-center gap-2 border border-green-500/40 text-green-400 bg-green-500/10">
            <Check className="w-4 h-4" />
            <span>Đang sử dụng</span>
        </div>
    );
}

function PlanCard(props: { tier: string; name: string; priceLabel: string; features: string[]; action: React.ReactNode; popular?: boolean }) {
    const style = TIER_STYLE[props.tier] ?? TIER_STYLE.BASIC;
    const Icon = style.icon;
    return (
        <div className={`relative flex flex-col rounded-2xl border-2 ${style.border} bg-gradient-to-br ${style.color} p-6 ${props.popular ? "ring-2 ring-purple-500/50" : ""}`}>
            {props.popular && (
                <div className="absolute -top-4 left-1/2 -translate-x-1/2 px-4 py-1 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full text-xs font-semibold text-white">
                    Phổ Biến
                </div>
            )}
            <div className="text-center mb-6">
                <div className={`inline-flex p-3 rounded-full bg-slate-800/50 mb-4 ${style.text}`}>
                    <Icon className="w-8 h-8" />
                </div>
                <h3 className="text-2xl font-bold text-white mb-2">{props.name}</h3>
                <div className={`text-3xl font-extrabold ${style.text}`}>{props.priceLabel}</div>
            </div>
            <ul className="space-y-3 mb-6 flex-grow">
                {props.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                        <Check className={`w-5 h-5 ${style.text} flex-shrink-0 mt-0.5`} />
                        <span className="text-slate-300 text-sm">{f}</span>
                    </li>
                ))}
            </ul>
            {props.action}
        </div>
    );
}

function CurrentStatus({ me, onChanged }: { me: NonNullable<Awaited<ReturnType<typeof membershipService.me>>>; onChanged: () => void }) {
    const [cancelling, setCancelling] = useState<string | null>(null);

    const cancel = async (id: string) => {
        setCancelling(id);
        try {
            await membershipService.cancel(id);
            toast.success("Đã huỷ đơn");
            onChanged();
        } catch (e: any) {
            toast.error(e?.message || "Không huỷ được đơn");
        } finally {
            setCancelling(null);
        }
    };

    return (
        <div className="mb-8 rounded-xl border-2 border-slate-700 bg-gradient-to-br from-slate-900/90 to-slate-800/90 p-6 shadow-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                    <div className="p-3 rounded-full bg-gradient-to-br from-blue-500/20 to-cyan-500/20 border border-blue-500/30">
                        <Sparkles className="w-6 h-6 text-blue-400" />
                    </div>
                    <div>
                        <p className="text-sm text-slate-400 mb-1">Gói hiện tại</p>
                        <p className="text-2xl font-bold text-white">
                            {me.active ? me.tier : "BASIC"}
                            {me.active && me.discountPercent > 0 && (
                                <span className="ml-2 text-base font-medium text-green-400">−{me.discountPercent}% giá thuê</span>
                            )}
                        </p>
                        {me.active && me.expiresAt && <p className="text-sm text-slate-400">Hết hạn {formatDate(me.expiresAt)}</p>}
                    </div>
                </div>
                <div className="flex items-center gap-3 rounded-lg border border-slate-700 bg-slate-900/60 px-4 py-2">
                    <Gift className="w-5 h-5 text-amber-400" />
                    <div>
                        <p className="text-xs text-slate-400">Hạng tích điểm</p>
                        <p className="font-semibold text-white">
                            {me.loyaltyTier} · {me.loyaltyPoints.toLocaleString("vi-VN")} điểm
                        </p>
                    </div>
                </div>
            </div>

            {me.pendingOrders.length > 0 && (
                <div className="space-y-2">
                    {me.pendingOrders.map((o) => (
                        <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm">
                            <span className="text-amber-300">
                                Đơn {o.orderNo}: gói {o.tier} {o.months} tháng — {formatVND(o.amount)} —{" "}
                                {o.method === "CASH" ? "chờ thanh toán tại quầy" : "chờ xác nhận thanh toán thẻ"}
                            </span>
                            <button
                                type="button"
                                disabled={cancelling === o.id}
                                onClick={() => cancel(o.id)}
                                className="bg-transparent border border-slate-600 rounded-md px-3 py-1 text-slate-300 hover:text-red-400 disabled:opacity-50"
                            >
                                {cancelling === o.id ? "Đang huỷ…" : "Huỷ đơn"}
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

function CheckoutModal({ plan, periods, onClose, onDone }: { plan: MembershipPlan; periods: number[]; onClose: () => void; onDone: () => void }) {
    const [months, setMonths] = useState(periods[0] ?? 1);
    const [method, setMethod] = useState<"STRIPE" | "CASH">("STRIPE");
    const [submitting, setSubmitting] = useState(false);
    const amount = useMemo(() => plan.monthlyPrice * months, [plan, months]);

    const payCash = async () => {
        setSubmitting(true);
        try {
            const { order } = await membershipService.checkout({ tier: plan.tier as PaidTier, months, method: "CASH" });
            toast.success(`Đã tạo đơn ${order.orderNo}. Vui lòng thanh toán tại quầy để kích hoạt gói.`);
            onDone();
        } catch (e: any) {
            toast.error(e?.message || "Không tạo được đơn");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label={`Mua ${plan.name}`}>
            <div className="max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto overscroll-contain rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
                <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-xl font-bold text-white">Mua {plan.name}</h2>
                    <button type="button" onClick={onClose} aria-label="Đóng" className="bg-transparent p-1 text-slate-400 hover:text-white">
                        <X className="h-5 w-5" />
                    </button>
                </div>

                <p className="mb-2 text-sm text-slate-400">Thời hạn</p>
                <div className="mb-5 grid grid-cols-4 gap-2">
                    {periods.map((m) => (
                        <button
                            key={m}
                            type="button"
                            onClick={() => setMonths(m)}
                            className={`rounded-lg border px-2 py-2 text-sm font-semibold ${months === m ? "border-cyan-400 bg-cyan-500/15 text-cyan-300" : "border-slate-700 bg-transparent text-slate-300"}`}
                        >
                            {m} tháng
                        </button>
                    ))}
                </div>

                <p className="mb-2 text-sm text-slate-400">Hình thức thanh toán</p>
                <div className="mb-5 grid grid-cols-2 gap-2">
                    {([
                        ["STRIPE", "Thẻ (Stripe)", CreditCard],
                        ["CASH", "Tại quầy", Store],
                    ] as const).map(([value, label, Icon]) => (
                        <button
                            key={value}
                            type="button"
                            onClick={() => setMethod(value)}
                            className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold ${method === value ? "border-cyan-400 bg-cyan-500/15 text-cyan-300" : "border-slate-700 bg-transparent text-slate-300"}`}
                        >
                            <Icon className="h-4 w-4" /> {label}
                        </button>
                    ))}
                </div>

                <div className="mb-5 flex items-center justify-between rounded-lg bg-slate-800/60 px-4 py-3">
                    <span className="text-slate-300">Tổng cộng</span>
                    <span className="text-xl font-bold text-white">{formatVND(amount)}</span>
                </div>

                {method === "STRIPE" ? (
                    <StripePaymentButton
                        key={months}
                        title="Thanh toán thẻ"
                        amount={amount}
                        createIntent={async () => {
                            const res = await membershipService.checkout({ tier: plan.tier as PaidTier, months, method: "STRIPE" });
                            return { clientSecret: res.clientSecret };
                        }}
                        onSuccess={() => {
                            toast.success("Thanh toán thành công. Gói sẽ được kích hoạt sau vài giây.");
                            // Activation happens on the Stripe webhook; refresh twice to pick it up.
                            onDone();
                            setTimeout(onDone, 4000);
                        }}
                    />
                ) : (
                    <button
                        type="button"
                        onClick={payCash}
                        disabled={submitting}
                        className="w-full rounded-lg bg-gradient-to-r from-cyan-600 to-blue-600 py-3 font-semibold text-white disabled:opacity-50"
                    >
                        {submitting ? <Loader2 className="h-5 w-5 animate-spin" /> : "Tạo đơn, thanh toán tại quầy"}
                    </button>
                )}
            </div>
        </div>
    );
}
