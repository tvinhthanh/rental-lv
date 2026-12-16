"use client";

import { useState } from "react";
import { PhoneCall, CheckCircle2 } from "lucide-react";
import { leadService } from "@/services/lead.service";

interface LeadFormProps {
    /** Ties the request to a car, so it goes to that car's branch. */
    vehicleId?: string;
    vehicleName?: string;
    title?: string;
    className?: string;
}

const PHONE_RE = /^(0|\+?84)\d{9}$/;

function errorText(err: any): string {
    const m = err?.message;
    if (Array.isArray(m)) return m[0];
    if (typeof m === "string" && m) return m;
    return "Không gửi được yêu cầu, vui lòng thử lại.";
}

/**
 * "Call me back" form for visitors without an account: they leave a name and number,
 * staff of the branch call them. No login, no customer profile needed.
 */
export default function LeadForm({ vehicleId, vehicleName, title = "Để lại số, chúng tôi gọi lại", className = "" }: LeadFormProps) {
    const [form, setForm] = useState({ fullName: "", phone: "", note: "", preferredDate: "", website: "" });
    const [sending, setSending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [done, setDone] = useState(false);

    const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        setForm((f) => ({ ...f, [k]: e.target.value }));

    async function submit(e: React.FormEvent) {
        e.preventDefault();
        setError(null);
        const phone = form.phone.replace(/[\s.-]/g, "");
        if (form.fullName.trim().length < 2) return setError("Vui lòng nhập họ tên.");
        if (!PHONE_RE.test(phone)) return setError("Số điện thoại chưa đúng, ví dụ 0912 345 678.");

        setSending(true);
        try {
            await leadService.submit({
                fullName: form.fullName.trim(),
                phone,
                note: form.note.trim() || undefined,
                preferredDate: form.preferredDate || undefined,
                vehicleId,
                website: form.website || undefined,
            });
            setDone(true);
        } catch (err) {
            setError(errorText(err));
        } finally {
            setSending(false);
        }
    }

    if (done) {
        return (
            <div className={`rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 ${className}`} role="status">
                <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" aria-hidden />
                    <div>
                        <p className="font-semibold text-white">Đã nhận yêu cầu của {form.fullName.trim()}</p>
                        <p className="mt-1 text-sm text-gray-300">
                            Nhân viên sẽ gọi tới số {form.phone} trong giờ làm việc{vehicleName ? ` để tư vấn về xe ${vehicleName}` : ""}.
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <form onSubmit={submit} noValidate className={`rounded-xl border border-white/10 bg-gray-900/60 p-5 ${className}`}>
            <div className="mb-4 flex items-center gap-2">
                <PhoneCall className="h-5 w-5 text-cyan-400" aria-hidden />
                <h2 className="text-lg font-semibold text-white">{title}</h2>
            </div>
            <p className="mb-4 text-sm text-gray-400">Chưa cần tài khoản. Nhân viên chi nhánh sẽ gọi để tư vấn và giữ xe cho bạn.</p>

            <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                    <span className="mb-1 block text-gray-300">Họ tên</span>
                    <input type="text" autoComplete="name" required value={form.fullName} onChange={set("fullName")}
                        className="input-dark w-full rounded-lg px-3 py-2" maxLength={100} />
                </label>
                <label className="block text-sm">
                    <span className="mb-1 block text-gray-300">Số điện thoại</span>
                    <input type="text" inputMode="tel" autoComplete="tel" required value={form.phone} onChange={set("phone")}
                        placeholder="0912 345 678" className="input-dark w-full rounded-lg px-3 py-2" maxLength={20} />
                </label>
                <label className="block text-sm">
                    <span className="mb-1 block text-gray-300">Ngày muốn nhận xe <span className="text-gray-500">(không bắt buộc)</span></span>
                    <input type="date" value={form.preferredDate} onChange={set("preferredDate")}
                        min={new Date().toISOString().slice(0, 10)} className="input-dark w-full rounded-lg px-3 py-2" />
                </label>
                <label className="block text-sm sm:col-span-2">
                    <span className="mb-1 block text-gray-300">Ghi chú <span className="text-gray-500">(không bắt buộc)</span></span>
                    <textarea rows={2} value={form.note} onChange={set("note")} maxLength={500}
                        placeholder="Số ngày thuê, giờ tiện nghe máy..." className="input-dark w-full rounded-lg px-3 py-2" />
                </label>
                {/* Honeypot: hidden from people and screen readers, bots fill it. */}
                <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden value={form.website}
                    onChange={set("website")} className="hidden" />
            </div>

            {error && <p className="mt-3 text-sm text-red-400" role="alert">{error}</p>}

            <button type="submit" disabled={sending}
                className="mt-4 w-full rounded-lg bg-cyan-600 px-4 py-2.5 font-medium text-white transition-colors hover:bg-cyan-700 disabled:opacity-60 sm:w-auto">
                {sending ? "Đang gửi..." : "Gọi lại cho tôi"}
            </button>
        </form>
    );
}
