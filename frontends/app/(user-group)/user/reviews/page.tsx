"use client";

// Brought over from the customcore branch (tag archive/customcore), adapted to main:
// only COMPLETED bookings without a review can be reviewed (same rule as POST /reviews),
// readable in light and dark mode.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Star, Car, CalendarDays } from "lucide-react";
import { toast } from "sonner";
import { useCustomer } from "@/hooks/useCustomer";
import { bookingService } from "@/services/booking.service";
import { reviewService } from "@/services/review.service";

const asItems = (res: any): any[] => (Array.isArray(res) ? res : res?.items ?? res?.data ?? []);
const errText = (e: any) => (Array.isArray(e?.message) ? e.message[0] : e?.message) || "Gửi đánh giá thất bại";

function Stars({ value, size = "h-5 w-5" }: { value: number; size?: string }) {
    return (
        <span className="inline-flex gap-0.5" aria-label={`${value} trên 5 sao`}>
            {[1, 2, 3, 4, 5].map((i) => (
                <Star key={i} className={`${size} ${i <= value ? "fill-amber-400 text-amber-400" : "text-gray-500"}`} aria-hidden />
            ))}
        </span>
    );
}

export default function UserReviewsPage() {
    const { customer, loading: customerLoading } = useCustomer();
    const [reviews, setReviews] = useState<any[]>([]);
    const [bookings, setBookings] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [form, setForm] = useState({ bookingId: "", rating: 5, comment: "" });
    const [submitting, setSubmitting] = useState(false);

    const reviewable = useMemo(() => {
        const reviewed = new Set(reviews.map((r) => r.bookingId).filter(Boolean));
        return bookings.filter((b) => b.status === "COMPLETED" && !reviewed.has(b.id));
    }, [bookings, reviews]);

    async function loadReviews(customerId: string) {
        setReviews(asItems(await reviewService.list({ customerId, limit: 100 })));
    }

    useEffect(() => {
        if (customerLoading) return;
        if (!customer) { setLoading(false); return; }
        (async () => {
            try {
                const [, bookingRes] = await Promise.all([
                    loadReviews(customer.id),
                    bookingService.list({ customerId: customer.id, status: "COMPLETED", limit: 100 }),
                ]);
                setBookings(asItems(bookingRes));
            } catch (err: any) {
                setError(err?.message || "Không tải được đánh giá");
            } finally {
                setLoading(false);
            }
        })();
    }, [customer, customerLoading]);

    async function submit(e: React.FormEvent) {
        e.preventDefault();
        const booking = reviewable.find((b) => b.id === form.bookingId);
        if (!customer || !booking) return;
        setSubmitting(true);
        try {
            // Server sets customerId from the token and checks the booking is ours and COMPLETED.
            await reviewService.create({
                bookingId: booking.id,
                customerId: customer.id, // required by the DTO; the server replaces it with the caller's own
                vehicleId: booking.vehicleId ?? booking.vehicle?.id,
                rating: form.rating,
                comment: form.comment.trim() || undefined,
            });
            toast.success("Cảm ơn bạn đã đánh giá");
            setForm({ bookingId: "", rating: 5, comment: "" });
            await loadReviews(customer.id);
        } catch (err) {
            toast.error(errText(err));
        } finally {
            setSubmitting(false);
        }
    }

    if (customerLoading || loading) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-[#0b1424] text-gray-300">
                <div className="loader" aria-label="Đang tải" />
            </div>
        );
    }

    if (!customer) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-[#0b1424] px-4 text-white">
                <div className="max-w-md space-y-3 text-center">
                    <h1 className="text-2xl font-semibold">Bạn cần hồ sơ khách hàng</h1>
                    <p className="text-gray-300">Cập nhật hồ sơ để đặt xe và gửi đánh giá sau chuyến đi.</p>
                    <Link href="/user/profile" className="inline-block rounded-lg bg-cyan-600 px-5 py-2.5 font-medium text-white hover:bg-cyan-700">
                        Đi tới hồ sơ
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-[#0b1424] text-white">
            <div className="mx-auto max-w-6xl space-y-8 px-4 py-14">
                <header className="space-y-2">
                    <h1 className="text-3xl font-bold sm:text-4xl">Đánh giá chuyến đi</h1>
                    <p className="text-gray-300">Sau khi trả xe, bạn có thể chấm điểm và nhận xét về xe đã thuê.</p>
                </header>

                {error && <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-red-300" role="alert">{error}</p>}

                <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                    <form onSubmit={submit} className="space-y-4 rounded-xl border border-white/10 bg-gray-900/60 p-5 md:col-span-1">
                        <h2 className="text-lg font-semibold">Gửi đánh giá</h2>
                        {reviewable.length === 0 ? (
                            <p className="text-sm text-gray-400">Không có chuyến nào chờ đánh giá. Chuyến đi sẽ hiện ở đây sau khi bạn trả xe.</p>
                        ) : (
                            <>
                                <label className="block text-sm">
                                    <span className="mb-1 block text-gray-300">Chuyến đi</span>
                                    <select required value={form.bookingId} onChange={(e) => setForm({ ...form, bookingId: e.target.value })}
                                        className="w-full rounded-lg px-3 py-2">
                                        <option value="">Chọn chuyến đi</option>
                                        {reviewable.map((b) => (
                                            <option key={b.id} value={b.id}>{b.bookingCode} · {b.vehicle?.name ?? "Xe"}</option>
                                        ))}
                                    </select>
                                </label>
                                <fieldset className="text-sm">
                                    <legend className="mb-1 text-gray-300">Chấm điểm</legend>
                                    <div className="flex gap-1">
                                        {[1, 2, 3, 4, 5].map((r) => (
                                            <button key={r} type="button" onClick={() => setForm({ ...form, rating: r })}
                                                aria-label={`${r} sao`} aria-pressed={form.rating === r} className="rounded p-0.5">
                                                <Star className={`h-7 w-7 ${r <= form.rating ? "fill-amber-400 text-amber-400" : "text-gray-500"}`} aria-hidden />
                                            </button>
                                        ))}
                                    </div>
                                </fieldset>
                                <label className="block text-sm">
                                    <span className="mb-1 block text-gray-300">Nhận xét <span className="text-gray-500">(không bắt buộc)</span></span>
                                    <textarea rows={3} maxLength={1000} value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })}
                                        placeholder="Xe sạch không, nhận trả xe có thuận tiện không..." className="w-full rounded-lg px-3 py-2" />
                                </label>
                                <button type="submit" disabled={submitting || !form.bookingId}
                                    className="w-full rounded-lg bg-cyan-600 py-2.5 font-medium text-white hover:bg-cyan-700 disabled:opacity-60">
                                    {submitting ? "Đang gửi..." : "Gửi đánh giá"}
                                </button>
                            </>
                        )}
                    </form>

                    <section className="space-y-4 md:col-span-2" aria-labelledby="my-reviews">
                        <div className="flex items-center justify-between">
                            <h2 id="my-reviews" className="text-lg font-semibold">Đánh giá của bạn</h2>
                            <span className="text-sm text-gray-400">{reviews.length} đánh giá</span>
                        </div>
                        {reviews.length === 0 ? (
                            <p className="rounded-xl border border-white/10 bg-gray-900/60 p-10 text-center text-gray-400">Bạn chưa gửi đánh giá nào.</p>
                        ) : (
                            <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                {reviews.map((rev) => (
                                    <li key={rev.id} className="rounded-xl border border-white/10 bg-gray-900/60 p-5">
                                        <Stars value={rev.rating} />
                                        <p className="mt-2 font-semibold">{rev.vehicle?.name ?? "Xe"}</p>
                                        <p className="mt-1 text-sm text-gray-300">{rev.comment || "Không có nhận xét"}</p>
                                        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-400">
                                            <span className="inline-flex items-center gap-1"><Car className="h-4 w-4" aria-hidden /> {rev.vehicle?.licensePlate ?? "—"}</span>
                                            <span className="inline-flex items-center gap-1"><CalendarDays className="h-4 w-4" aria-hidden /> {new Date(rev.createdAt).toLocaleDateString("vi-VN")}</span>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </div>
            </div>
        </div>
    );
}
