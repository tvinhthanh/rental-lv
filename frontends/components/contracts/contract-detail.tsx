"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { AlertTriangle, Check, Download, Eye, FilePenLine, PenLine, RefreshCw, Trash2, X } from "lucide-react";
import {
    apiErrorMessage,
    contractPdfPath,
    contractService,
    openContractPdf,
} from "@/services/contract.service";
import { ContractStatusBadge, fmtDate, fmtDateTime, rentalDays, vnd } from "./contract-ui";
import SignaturePad, { type SignaturePadHandle } from "./signature-pad";

type Props = {
    contractId: string;
    onClose: () => void;
    /** Called after anything that changes the contract, so the list can refresh. */
    onChanged?: () => void;
    canDelete?: boolean;
    /** Name suggested under the Party A signature (the staff member signing). */
    staffName?: string;
    /** Extra sections under the contract (employee: deposit and handover forms). */
    children?: (contract: any, reload: () => void) => ReactNode;
};

function Field({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex justify-between gap-4 py-1.5 text-sm">
            <dt className="shrink-0 text-slate-500">{label}</dt>
            <dd className="text-right text-slate-200">{children || "—"}</dd>
        </div>
    );
}

function Section({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) {
    return (
        <section className={`rounded-xl border border-slate-800 bg-slate-900/50 px-4 py-3 ${className}`}>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">{title}</h3>
            <dl className="divide-y divide-slate-800/70">{children}</dl>
        </section>
    );
}

function Steps({ c }: { c: any }) {
    const b = c.booking ?? {};
    const steps = [
        { label: "Lập hợp đồng", at: c.createdAt, done: true },
        { label: "Hai bên ký", at: c.signedAt, done: !!c.signedAt || ["SIGNED", "COMPLETED"].includes(c.status) },
        { label: "Giao xe", at: b.handover?.createdAt, done: !!b.handover },
        { label: "Nhận lại xe", at: b.returnReport?.createdAt, done: !!b.returnReport },
        { label: "Hoàn tất", at: null, done: c.status === "COMPLETED" },
    ];
    if (c.status === "CANCELLED") {
        return (
            <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-sm text-rose-200">
                <X className="h-4 w-4 shrink-0" />
                Hợp đồng đã chấm dứt do đơn đặt xe bị hủy{c.cancelledAt ? ` lúc ${fmtDateTime(c.cancelledAt)}` : ""}.
                {b.cancelReason ? ` Lý do: ${b.cancelReason}` : ""}
            </div>
        );
    }
    const current = steps.findIndex((s) => !s.done);
    return (
        <ol className="grid grid-cols-5 gap-1" aria-label="Tiến trình hợp đồng">
            {steps.map((s, i) => (
                <li key={s.label} className="min-w-0">
                    <div className={`h-1 rounded-full ${s.done ? "bg-cyan-400" : i === current ? "bg-cyan-400/30" : "bg-slate-800"}`} />
                    <p className={`mt-1.5 truncate text-xs font-medium ${s.done ? "text-slate-200" : i === current ? "text-cyan-300" : "text-slate-500"}`}>
                        {s.label}
                    </p>
                    {s.at && <p className="truncate text-[11px] text-slate-500">{fmtDate(s.at)}</p>}
                </li>
            ))}
        </ol>
    );
}

export default function ContractDetail({ contractId, onClose, onChanged, canDelete, staffName, children }: Props) {
    const [c, setC] = useState<any | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [mode, setMode] = useState<"view" | "edit" | "sign">("view");
    const [showTerms, setShowTerms] = useState(false);

    const load = useCallback(async () => {
        try {
            setC(await contractService.get(contractId));
            setError(null);
        } catch (e) {
            setError(apiErrorMessage(e, "Không tải được hợp đồng"));
        }
    }, [contractId]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- data loading
        load();
    }, [load]);

    const changed = useCallback(async () => {
        await load();
        onChanged?.();
    }, [load, onChanged]);

    async function pdf(kind: "view" | "download") {
        if (!c) return;
        setBusy(kind);
        try {
            await openContractPdf(contractPdfPath(c.id), `hop-dong-${c.contractNo}.pdf`, kind);
        } catch (e) {
            toast.error(apiErrorMessage(e, "Không tải được file PDF"));
        } finally {
            setBusy(null);
        }
    }

    async function remove() {
        if (!c) return;
        if (!window.confirm(`Xóa hợp đồng ${c.contractNo}? Đơn đặt xe sẽ quay về trạng thái "Đã xác nhận" để lập hợp đồng mới.`)) return;
        setBusy("delete");
        try {
            await contractService.remove(c.id);
            toast.success("Đã xóa hợp đồng");
            onChanged?.();
            onClose();
        } catch (e) {
            toast.error(apiErrorMessage(e, "Xóa hợp đồng thất bại"));
        } finally {
            setBusy(null);
        }
    }

    async function regenerate() {
        if (!c) return;
        setBusy("regen");
        try {
            const r: any = await contractService.regeneratePdf(c.id);
            if (r?.ok) toast.success("Đã cập nhật bản lưu trữ PDF");
            else toast.error(`Chưa lưu được bản PDF: ${r?.error ?? "lỗi không rõ"}. Vẫn xem và tải PDF trực tiếp được.`);
            await changed();
        } finally {
            setBusy(null);
        }
    }

    if (error) {
        return (
            <div className="p-6">
                <p className="text-rose-300">{error}</p>
                <button onClick={load} className="mt-3 text-sm text-slate-300 underline">
                    Thử lại
                </button>
            </div>
        );
    }
    if (!c) {
        return (
            <div className="space-y-3 p-6" aria-busy="true">
                <div className="h-8 w-1/2 animate-pulse rounded bg-slate-800" />
                <div className="h-24 animate-pulse rounded bg-slate-900" />
                <div className="h-40 animate-pulse rounded bg-slate-900" />
            </div>
        );
    }

    const b = c.booking ?? {};
    const cu = b.customer ?? {};
    const v = b.vehicle ?? {};
    const days = rentalDays(c.startDate, c.endDate);
    const isDraft = c.status === "DRAFT";
    const canSign = isDraft && b.status === "CONTRACTED";
    const licenseExpiry = cu.driverLicenseExpiry ? new Date(cu.driverLicenseExpiry) : null;
    const licenseWarn = licenseExpiry && c.endDate && licenseExpiry < new Date(c.endDate);
    const missing = [!cu.nationalId && "số CCCD", !cu.driverLicenseNo && "số bằng lái", !cu.address && "địa chỉ"].filter(Boolean) as string[];

    return (
        <div className="flex h-full min-h-0 flex-col">
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-6 py-4">
                <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-mono text-lg font-bold text-white">{c.contractNo}</h2>
                        <ContractStatusBadge status={c.status} />
                    </div>
                    <p className="mt-0.5 text-sm text-slate-400">
                        Hợp đồng thuê xe tự lái · Đơn {b.bookingCode} · Lập {fmtDateTime(c.createdAt)}
                        {c.createdBy ? ` bởi ${c.createdBy}` : ""}
                    </p>
                </div>
                <button onClick={onClose} aria-label="Đóng" className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white">
                    <X className="h-5 w-5" />
                </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
                {/* Actions */}
                <div className="flex flex-wrap gap-2">
                    {canSign && mode === "view" && (
                        <button
                            onClick={() => setMode("sign")}
                            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-3.5 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-400"
                        >
                            <PenLine className="h-4 w-4" /> Ký hợp đồng
                        </button>
                    )}
                    <button
                        onClick={() => pdf("view")}
                        disabled={!!busy}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3.5 py-2 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                    >
                        <Eye className="h-4 w-4" /> {busy === "view" ? "Đang mở…" : "Xem PDF"}
                    </button>
                    <button
                        onClick={() => pdf("download")}
                        disabled={!!busy}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3.5 py-2 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                    >
                        <Download className="h-4 w-4" /> {busy === "download" ? "Đang tải…" : "Tải PDF"}
                    </button>
                    {isDraft && mode === "view" && (
                        <button
                            onClick={() => setMode("edit")}
                            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3.5 py-2 text-sm text-slate-200 hover:bg-slate-800"
                        >
                            <FilePenLine className="h-4 w-4" /> Sửa
                        </button>
                    )}
                    <span className="flex-1" />
                    <button
                        onClick={regenerate}
                        disabled={!!busy}
                        title="Tạo lại bản PDF lưu trữ từ dữ liệu hiện tại"
                        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs text-slate-400 hover:bg-slate-800 hover:text-slate-200 disabled:opacity-50"
                    >
                        <RefreshCw className={`h-3.5 w-3.5 ${busy === "regen" ? "animate-spin" : ""}`} /> Lưu lại PDF
                    </button>
                    {canDelete && isDraft && !b.handover && (
                        <button
                            onClick={remove}
                            disabled={!!busy}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-transparent px-2.5 py-2 text-xs text-rose-300 hover:bg-rose-950/40 disabled:opacity-50"
                        >
                            <Trash2 className="h-3.5 w-3.5" /> Xóa
                        </button>
                    )}
                </div>

                {isDraft && b.status !== "CONTRACTED" && (
                    <p className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-sm text-amber-200">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        Đơn đặt xe đang ở trạng thái {b.status}, chưa ký được hợp đồng.
                    </p>
                )}

                {mode === "sign" && (
                    <SignPanel
                        contract={c}
                        staffName={staffName || c.createdBy || ""}
                        onCancel={() => setMode("view")}
                        onDone={async () => {
                            setMode("view");
                            await changed();
                        }}
                    />
                )}
                {mode === "edit" && (
                    <EditPanel
                        contract={c}
                        onCancel={() => setMode("view")}
                        onDone={async () => {
                            setMode("view");
                            await changed();
                        }}
                    />
                )}

                <Steps c={c} />

                {missing.length > 0 && isDraft && (
                    <p className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-sm text-amber-200">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        Hồ sơ khách còn thiếu {missing.join(", ")}. Nên bổ sung trước khi ký để hợp đồng in đủ thông tin Bên B.
                    </p>
                )}

                <div className="grid gap-4 md:grid-cols-2">
                    <Section title="Bên thuê (Bên B)">
                        <Field label="Họ tên">{cu.fullName}</Field>
                        <Field label="Điện thoại">{cu.phone}</Field>
                        <Field label="Email">{cu.email}</Field>
                        <Field label="CCCD">{cu.nationalId}</Field>
                        <Field label="Bằng lái">
                            {cu.driverLicenseNo}
                            {licenseExpiry && (
                                <span className={`block text-xs ${licenseWarn ? "text-amber-300" : "text-slate-500"}`}>
                                    hết hạn {fmtDate(licenseExpiry)}
                                    {licenseWarn ? " (trước ngày trả xe)" : ""}
                                </span>
                            )}
                        </Field>
                    </Section>

                    <Section title="Xe cho thuê">
                        <Field label="Xe">{[v.brand?.name && !String(v.name ?? "").startsWith(v.brand.name) ? v.brand.name : "", v.name].filter(Boolean).join(" ")}</Field>
                        <Field label="Biển số">
                            <span className="font-mono">{v.licensePlate}</span>
                        </Field>
                        <Field label="Loại / số chỗ">{[v.vehicleType, v.seatCount ? `${v.seatCount} chỗ` : ""].filter(Boolean).join(" · ")}</Field>
                        <Field label="Màu / năm">{[v.color, v.year].filter(Boolean).join(" · ")}</Field>
                    </Section>

                    <Section title="Thời hạn">
                        <Field label="Nhận xe">{fmtDateTime(c.startDate)}</Field>
                        <Field label="Trả xe">{fmtDateTime(c.endDate)}</Field>
                        <Field label="Số ngày">{days} ngày</Field>
                        <Field label="Nơi nhận">{b.branch?.name}</Field>
                        <Field label="Nơi trả">{(b.returnBranch ?? b.branch)?.name}</Field>
                    </Section>

                    <Section title="Giá trị">
                        <Field label="Tiền thuê">{vnd(b.baseAmount)}</Field>
                        {b.discountAmount > 0 && <Field label="Giảm giá">- {vnd(b.discountAmount)}</Field>}
                        <Field label="Tổng giá trị">
                            <span className="font-semibold text-white">{vnd(c.totalAmount)}</span>
                        </Field>
                        <Field label="Cọc theo hợp đồng">{vnd(c.depositAmount)}</Field>
                        <Field label="Cọc đã thu">
                            {b.deposit ? (
                                <span className={b.deposit.status === "HELD" ? "text-emerald-300" : "text-slate-300"}>{vnd(b.deposit.totalAmount)}</span>
                            ) : (
                                <span className="text-slate-500">Chưa thu</span>
                            )}
                        </Field>
                    </Section>
                </div>

                {c.notes && (
                    <section className="rounded-xl border border-slate-800 bg-slate-900/50 px-4 py-3">
                        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Thỏa thuận khác</h3>
                        <p className="whitespace-pre-line text-sm text-slate-200">{c.notes}</p>
                    </section>
                )}

                {(c.customerSignature || c.employeeSignature) && (
                    <section className="rounded-xl border border-slate-800 bg-slate-900/50 px-4 py-3">
                        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-400">
                            Chữ ký{c.signedAt ? ` · ${fmtDateTime(c.signedAt)}` : ""}
                        </h3>
                        <div className="grid grid-cols-2 gap-4">
                            {[
                                { t: "Đại diện Bên A", img: c.employeeSignature, name: c.signedBy },
                                { t: "Bên B", img: c.customerSignature, name: cu.fullName },
                            ].map((s) => (
                                <figure key={s.t} className="text-center">
                                    <figcaption className="text-xs text-slate-500">{s.t}</figcaption>
                                    <div className="mt-1 flex h-20 items-center justify-center rounded-md" style={{ background: "#ffffff" }}>
                                        {/* eslint-disable-next-line @next/next/no-img-element -- data URL */}
                                        {s.img && <img src={s.img} alt={`Chữ ký ${s.t}`} className="max-h-16 max-w-full" />}
                                    </div>
                                    <p className="mt-1 text-sm text-slate-200">{s.name}</p>
                                </figure>
                            ))}
                        </div>
                    </section>
                )}

                <section className="rounded-xl border border-slate-800 bg-slate-900/50">
                    <button
                        onClick={() => setShowTerms((s) => !s)}
                        aria-expanded={showTerms}
                        className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-400 hover:text-slate-200"
                    >
                        Điều khoản (Điều 4 trở đi)
                        <span className="text-[11px] normal-case tracking-normal">{showTerms ? "Thu gọn" : "Xem"}</span>
                    </button>
                    {showTerms && (
                        <div className="max-h-80 overflow-y-auto whitespace-pre-line border-t border-slate-800 px-4 py-3 text-sm leading-relaxed text-slate-300">
                            {c.terms || "Dùng mẫu điều khoản mặc định."}
                        </div>
                    )}
                </section>

                {children?.(c, changed)}
            </div>
        </div>
    );
}

function SignPanel({ contract, staffName, onCancel, onDone }: { contract: any; staffName: string; onCancel: () => void; onDone: () => void }) {
    const customerPad = useRef<SignaturePadHandle>(null);
    const staffPad = useRef<SignaturePadHandle>(null);
    const [inked, setInked] = useState({ customer: false, staff: false });
    const [signedBy, setSignedBy] = useState(staffName);
    const [agreed, setAgreed] = useState(false);
    const [saving, setSaving] = useState(false);
    const customer = contract.booking?.customer?.fullName ?? "Khách hàng";
    const ready = inked.customer && inked.staff && signedBy.trim() && agreed;

    async function submit() {
        const customerSignature = customerPad.current?.toDataURL();
        const employeeSignature = staffPad.current?.toDataURL();
        if (!customerSignature || !employeeSignature) return;
        setSaving(true);
        try {
            await contractService.sign(contract.id, { customerSignature, employeeSignature, signedBy: signedBy.trim() });
            toast.success(`Đã ký hợp đồng ${contract.contractNo}`);
            onDone();
        } catch (e) {
            toast.error(apiErrorMessage(e, "Ký hợp đồng thất bại"));
        } finally {
            setSaving(false);
        }
    }

    return (
        <section className="rounded-xl border border-cyan-500/30 bg-cyan-950/10 p-4">
            <h3 className="font-semibold text-white">Ký hợp đồng</h3>
            <p className="mt-1 text-sm text-slate-400">
                Mời khách đọc bản PDF trước khi ký. Sau khi ký, hợp đồng không sửa được nữa; ngày, xe và giá của đơn đặt xe cũng bị khóa.
            </p>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
                <SignaturePad ref={customerPad} label={`Bên B: ${customer}`} onChange={(v) => setInked((s) => ({ ...s, customer: v }))} />
                <SignaturePad ref={staffPad} label="Đại diện Bên A" onChange={(v) => setInked((s) => ({ ...s, staff: v }))} />
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
                <label className="block text-sm">
                    <span className="text-slate-300">Họ tên đại diện Bên A</span>
                    <input
                        value={signedBy}
                        onChange={(e) => setSignedBy(e.target.value)}
                        maxLength={120}
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100 focus:border-cyan-500 focus:outline-none"
                    />
                </label>
                <label className="flex items-start gap-2 self-end text-sm text-slate-300">
                    <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 h-4 w-4 accent-cyan-500" />
                    Khách hàng đã đọc, hiểu và đồng ý toàn bộ điều khoản của hợp đồng.
                </label>
            </div>
            <div className="mt-4 flex justify-end gap-2">
                <button onClick={onCancel} className="rounded-lg px-3.5 py-2 text-sm text-slate-300 hover:bg-slate-800">
                    Hủy
                </button>
                <button
                    onClick={submit}
                    disabled={!ready || saving}
                    className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-3.5 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
                >
                    <Check className="h-4 w-4" /> {saving ? "Đang lưu…" : "Xác nhận ký"}
                </button>
            </div>
        </section>
    );
}

function EditPanel({ contract, onCancel, onDone }: { contract: any; onCancel: () => void; onDone: () => void }) {
    const [deposit, setDeposit] = useState(String(contract.depositAmount ?? 0));
    const [notes, setNotes] = useState(contract.notes ?? "");
    const [terms, setTerms] = useState(contract.terms ?? "");
    const [saving, setSaving] = useState(false);
    const total = contract.totalAmount ?? 0;
    const depositNum = Number(deposit);
    const depositError = !Number.isFinite(depositNum) || depositNum < 0 ? "Số tiền không hợp lệ" : depositNum > total ? "Không được lớn hơn tổng giá trị" : null;

    async function save() {
        if (depositError) return;
        setSaving(true);
        try {
            await contractService.update(contract.id, { depositAmount: depositNum, notes, terms });
            toast.success("Đã lưu hợp đồng");
            onDone();
        } catch (e) {
            toast.error(apiErrorMessage(e, "Lưu hợp đồng thất bại"));
        } finally {
            setSaving(false);
        }
    }

    return (
        <section className="space-y-3 rounded-xl border border-slate-700 bg-slate-900/60 p-4">
            <h3 className="font-semibold text-white">Sửa hợp đồng</h3>
            <p className="text-sm text-slate-400">Ngày thuê, xe và giá đi theo đơn đặt xe; sửa ở đơn đặt xe thì hợp đồng tự cập nhật.</p>
            <label className="block max-w-xs text-sm">
                <span className="text-slate-300">Tiền đặt cọc (đ)</span>
                <input
                    type="number"
                    min={0}
                    step={1000}
                    value={deposit}
                    onChange={(e) => setDeposit(e.target.value)}
                    aria-invalid={!!depositError}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 tabular-nums text-slate-100 focus:border-cyan-500 focus:outline-none aria-[invalid=true]:border-rose-500"
                />
                <span className={`mt-1 block text-xs ${depositError ? "text-rose-300" : "text-slate-500"}`}>
                    {depositError ?? `${total ? Math.round((depositNum / total) * 100) : 0}% tổng giá trị ${vnd(total)}`}
                </span>
            </label>
            <label className="block text-sm">
                <span className="text-slate-300">Thỏa thuận khác</span>
                <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={2}
                    maxLength={2000}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100 focus:border-cyan-500 focus:outline-none"
                />
            </label>
            <label className="block text-sm">
                <span className="text-slate-300">Điều khoản</span>
                <textarea
                    value={terms}
                    onChange={(e) => setTerms(e.target.value)}
                    rows={10}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs leading-relaxed text-slate-100 focus:border-cyan-500 focus:outline-none"
                />
            </label>
            <div className="flex justify-end gap-2">
                <button onClick={onCancel} className="rounded-lg px-3.5 py-2 text-sm text-slate-300 hover:bg-slate-800">
                    Hủy
                </button>
                <button
                    onClick={save}
                    disabled={saving || !!depositError}
                    className="rounded-lg bg-cyan-500 px-3.5 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
                >
                    {saving ? "Đang lưu…" : "Lưu"}
                </button>
            </div>
        </section>
    );
}

/** Modal shell around ContractDetail. */
export function ContractDialog({ children, onClose }: { children: ReactNode; onClose: () => void }) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        const prev = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            window.removeEventListener("keydown", onKey);
            document.body.style.overflow = prev;
        };
    }, [onClose]);
    return (
        <div className="fixed inset-0 z-[999] flex items-stretch justify-end bg-black/60" onMouseDown={onClose}>
            <div
                role="dialog"
                aria-modal="true"
                onMouseDown={(e) => e.stopPropagation()}
                className="flex h-full max-h-screen w-full max-w-4xl flex-col border-l border-slate-800 bg-slate-950 shadow-xl"
            >
                {children}
            </div>
        </div>
    );
}
