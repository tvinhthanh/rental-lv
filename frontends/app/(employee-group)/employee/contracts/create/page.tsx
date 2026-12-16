"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, FileText } from "lucide-react";
import { bookingService } from "@/services/booking.service";
import { apiErrorMessage, contractService } from "@/services/contract.service";
import { fmtDateTime, rentalDays, vnd } from "@/components/contracts/contract-ui";

const roundThousand = (n: number) => Math.round(n / 1000) * 1000;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="flex justify-between gap-4 py-1.5 text-sm">
            <dt className="text-slate-500">{label}</dt>
            <dd className="text-right text-slate-200">{children || "—"}</dd>
        </div>
    );
}

function CreateContractContent() {
    const params = useSearchParams();
    const router = useRouter();
    const bookingId = params.get("bookingId") ?? "";

    const [booking, setBooking] = useState<any | null>(null);
    const [loadError, setLoadError] = useState<string | null>(bookingId ? null : "Thiếu mã đơn đặt xe");
    const [depositPercent, setDepositPercent] = useState(30);
    const [deposit, setDeposit] = useState("");
    const [notes, setNotes] = useState("");
    const [defaultTerms, setDefaultTerms] = useState("");
    const [customTerms, setCustomTerms] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!bookingId) return;
        Promise.all([bookingService.get(bookingId), contractService.defaults()])
            .then(([res, defaults]: any[]) => {
                const b = res?.data || res;
                setBooking(b);
                setDefaultTerms(defaults?.terms ?? "");
                const pct = defaults?.depositPercent ?? 30;
                setDepositPercent(pct);
                setDeposit(String(roundThousand(((b?.totalAmount ?? 0) * pct) / 100)));
            })
            .catch((e) => setLoadError(apiErrorMessage(e, "Không tải được đơn đặt xe")));
    }, [bookingId]);

    const total = booking?.totalAmount ?? 0;
    const depositNum = Number(deposit);
    const depositError =
        deposit.trim() === "" || !Number.isFinite(depositNum) || depositNum < 0
            ? "Nhập số tiền hợp lệ"
            : depositNum > total
                ? "Không được lớn hơn tổng giá trị"
                : null;
    const blocked = booking && !["PENDING", "CONFIRMED"].includes(booking.status) ? booking.status : null;

    async function submit(e: FormEvent) {
        e.preventDefault();
        if (depositError || blocked) return;
        setSubmitting(true);
        try {
            const created: any = await contractService.create({
                bookingId,
                depositAmount: depositNum,
                notes: notes.trim() || undefined,
                terms: customTerms !== null && customTerms.trim() ? customTerms : undefined,
            });
            toast.success(`Đã lập hợp đồng ${created.contractNo}. Mời khách đọc và ký.`);
            router.push(`/employee/contracts?contractId=${created.id}`);
        } catch (err) {
            toast.error(apiErrorMessage(err, "Lập hợp đồng thất bại"));
            setSubmitting(false);
        }
    }

    if (loadError) return <p className="p-6 text-rose-300">{loadError}</p>;
    if (!booking) {
        return (
            <div className="mx-auto max-w-4xl space-y-3 p-6" aria-busy="true">
                <div className="h-8 w-64 animate-pulse rounded bg-slate-800" />
                <div className="h-48 animate-pulse rounded bg-slate-900" />
            </div>
        );
    }

    const cu = booking.customer ?? {};
    const v = booking.vehicle ?? {};
    const missing = [!cu.nationalId && "số CCCD", !cu.driverLicenseNo && "số bằng lái", !cu.address && "địa chỉ"].filter(Boolean);
    const input =
        "mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100 focus:border-cyan-500 focus:outline-none";

    return (
        <form onSubmit={submit} className="mx-auto max-w-4xl px-4 py-6 text-slate-200 sm:px-6">
            <Link href="/employee/bookings" className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-200">
                <ArrowLeft className="h-4 w-4" /> Đơn đặt xe
            </Link>
            <h1 className="text-2xl font-bold text-white">Lập hợp đồng thuê xe</h1>
            <p className="mt-1 text-sm text-slate-400">
                Đơn <span className="font-mono text-slate-200">{booking.bookingCode}</span>. Ngày thuê, xe và giá lấy từ đơn đặt xe; hợp đồng lập xong ở trạng thái Chờ ký.
            </p>

            {blocked && (
                <p className="mt-4 rounded-lg border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-sm text-amber-200">
                    Đơn đang ở trạng thái {blocked}, không lập được hợp đồng. Chỉ đơn Chờ xác nhận hoặc Đã xác nhận mới lập được.
                </p>
            )}
            {missing.length > 0 && (
                <p className="mt-4 rounded-lg border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-sm text-amber-200">
                    Hồ sơ khách còn thiếu {missing.join(", ")}. Hợp đồng vẫn lập được, nhưng nên bổ sung trước khi ký.
                </p>
            )}

            <div className="mt-6 grid gap-4 md:grid-cols-2">
                <section className="rounded-xl border border-slate-800 bg-slate-900/50 px-4 py-3">
                    <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Bên thuê</h2>
                    <dl className="divide-y divide-slate-800/70">
                        <Row label="Họ tên">{cu.fullName}</Row>
                        <Row label="Điện thoại">{cu.phone}</Row>
                        <Row label="CCCD">{cu.nationalId}</Row>
                        <Row label="Bằng lái">{cu.driverLicenseNo}</Row>
                    </dl>
                </section>
                <section className="rounded-xl border border-slate-800 bg-slate-900/50 px-4 py-3">
                    <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Xe và thời hạn</h2>
                    <dl className="divide-y divide-slate-800/70">
                        <Row label="Xe">
                            {v.name} <span className="font-mono text-slate-400">{v.licensePlate}</span>
                        </Row>
                        <Row label="Nhận xe">{fmtDateTime(booking.pickupDate)}</Row>
                        <Row label="Trả xe">{fmtDateTime(booking.returnDate)}</Row>
                        <Row label="Tổng giá trị">
                            <span className="font-semibold text-white">{vnd(total)}</span>
                            <span className="block text-xs text-slate-500">
                                {rentalDays(booking.pickupDate, booking.returnDate)} ngày
                                {booking.discountAmount > 0 ? `, đã giảm ${vnd(booking.discountAmount)}` : ""}
                            </span>
                        </Row>
                    </dl>
                </section>
            </div>

            <section className="mt-4 space-y-4 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
                <label className="block max-w-sm text-sm">
                    <span className="text-slate-300">Tiền đặt cọc (đ)</span>
                    <input
                        type="number"
                        min={0}
                        step={1000}
                        value={deposit}
                        onChange={(e) => setDeposit(e.target.value)}
                        aria-invalid={!!depositError}
                        className={`${input} tabular-nums aria-[invalid=true]:border-rose-500`}
                    />
                    <span className={`mt-1 block text-xs ${depositError ? "text-rose-300" : "text-slate-500"}`}>
                        {depositError ??
                            `${total ? Math.round((depositNum / total) * 100) : 0}% tổng giá trị (mặc định ${depositPercent}%). Thu khi giao xe.`}
                    </span>
                </label>

                <label className="block text-sm">
                    <span className="text-slate-300">Thỏa thuận khác (không bắt buộc)</span>
                    <textarea
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        rows={2}
                        maxLength={2000}
                        placeholder="VD: Giao xe tận nơi tại 45 Lê Lợi, phí 200.000 đ; khách được đi tối đa 300 km/ngày."
                        className={input}
                    />
                </label>

                <div>
                    <div className="flex items-center justify-between text-sm">
                        <span className="text-slate-300">Điều khoản</span>
                        <button
                            type="button"
                            onClick={() => setCustomTerms((t) => (t === null ? defaultTerms : null))}
                            className="bg-transparent text-xs text-cyan-300 hover:text-cyan-200"
                        >
                            {customTerms === null ? "Tùy chỉnh cho hợp đồng này" : "Dùng điều khoản mặc định"}
                        </button>
                    </div>
                    {customTerms === null ? (
                        <p className="mt-1 text-sm text-slate-500">
                            Dùng điều khoản mặc định (Điều 4–8: quyền và nghĩa vụ hai bên, phụ phí, chấm dứt, điều khoản chung). Admin chỉnh mẫu ở Cài đặt › Hợp đồng.
                        </p>
                    ) : (
                        <textarea
                            value={customTerms}
                            onChange={(e) => setCustomTerms(e.target.value)}
                            rows={14}
                            className={`${input} font-mono text-xs leading-relaxed`}
                        />
                    )}
                </div>
            </section>

            <div className="mt-6 flex items-center justify-end gap-3">
                <Link href="/employee/bookings" className="rounded-lg px-4 py-2 text-sm text-slate-300 hover:bg-slate-800">
                    Hủy
                </Link>
                <button
                    type="submit"
                    disabled={submitting || !!depositError || !!blocked}
                    className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
                >
                    <FileText className="h-4 w-4" /> {submitting ? "Đang lập…" : "Lập hợp đồng"}
                </button>
            </div>
        </form>
    );
}

export default function CreateContractPage() {
    return (
        <Suspense fallback={null}>
            <CreateContractContent />
        </Suspense>
    );
}
