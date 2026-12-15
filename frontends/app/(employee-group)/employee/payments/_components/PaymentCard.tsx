import { translateStatus } from "@/lib/utils";
import { Badge, Field, Fields, RecordCard, RecordFooter, RecordHeader, type Tone } from "@/components/admin/record-card";

const METHOD: Record<string, string> = {
    CASH: "Tiền mặt",
    BANK_TRANSFER: "Chuyển khoản",
    CREDIT_CARD: "Thẻ tín dụng",
    DEBIT_CARD: "Thẻ ghi nợ",
    E_WALLET: "Ví điện tử",
    STRIPE: "Thẻ (Stripe)",
    STRIPE_REFUND: "Hoàn tiền thẻ",
    OTHER: "Khác",
};

const STATUS_TONE: Record<string, Tone> = { SUCCESS: "green", FAILED: "red", PENDING: "amber" };

export default function PaymentCard({ payment, onClick }: any) {
    const status = payment.status || "SUCCESS";
    const paidAt = payment.paidAt ? new Date(payment.paidAt) : null;
    const refund = (payment.amount ?? 0) < 0;

    return (
        <RecordCard onClick={onClick}>
            <RecordHeader
                title={<span className="font-mono">{payment.invoiceNo || "—"}</span>}
                subtitle={METHOD[payment.method] || payment.method}
                badge={<Badge tone={STATUS_TONE[status] ?? "neutral"}>{translateStatus(status, "payment")}</Badge>}
            />
            <Fields>
                <Field label="Booking">{payment.bookingCode && <span className="font-mono">{payment.bookingCode}</span>}</Field>
                <Field label="Khách hàng">{payment.customerName}</Field>
                <Field label="Xe" wide>
                    {[payment.vehicleName, payment.licensePlate].filter(Boolean).join(" · ") || null}
                </Field>
                <Field label="Thời gian">
                    {paidAt && (
                        <span className="tabular-nums">
                            {paidAt.toLocaleDateString("vi-VN")}{" "}
                            {paidAt.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}
                        </span>
                    )}
                </Field>
                {payment.referenceNo && <Field label="Mã tham chiếu">{payment.referenceNo}</Field>}
            </Fields>
            <RecordFooter>
                <span className="min-w-0 truncate text-xs text-slate-400" title={payment.note}>
                    {payment.note || (refund ? "Hoàn tiền" : "")}
                </span>
                <span
                    className={`shrink-0 whitespace-nowrap text-base font-semibold tabular-nums ${refund ? "text-rose-300" : "text-slate-100"}`}
                >
                    {payment.amount?.toLocaleString("vi-VN")} đ
                </span>
            </RecordFooter>
        </RecordCard>
    );
}
