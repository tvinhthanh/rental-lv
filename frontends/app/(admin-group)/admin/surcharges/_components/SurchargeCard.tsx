import { Badge, Field, Fields, RecordCard, RecordFooter, RecordHeader, type Tone } from "@/components/admin/record-card";

const TYPE: Record<string, [string, Tone]> = {
    FUEL_SHORTAGE: ["Thiếu nhiên liệu", "amber"],
    OVER_MILEAGE: ["Vượt km", "blue"],
    DAMAGE: ["Hư hỏng", "red"],
    LATE_RETURN: ["Trả trễ", "amber"],
    CLEANING: ["Vệ sinh", "neutral"],
    OTHER: ["Khác", "neutral"],
};

export default function SurchargeCard({ surcharge, onClick }: any) {
    const invoice = surcharge.invoice;
    const booking = invoice?.booking;
    const customer = booking?.customer || invoice?.customer;
    const vehicle = booking?.vehicle;
    const [label, tone] = TYPE[surcharge.surchargeType] ?? [surcharge.surchargeType || "Khác", "neutral" as Tone];
    const inactive = surcharge.status === "INACTIVE";

    return (
        <RecordCard onClick={onClick}>
            <RecordHeader
                title={surcharge.name || label}
                subtitle={<span className="font-mono">{invoice?.invoiceNo || "Chưa có hóa đơn"}</span>}
                badge={<Badge tone={tone}>{label}</Badge>}
            />
            <Fields>
                <Field label="Booking">{booking?.bookingCode && <span className="font-mono">{booking.bookingCode}</span>}</Field>
                <Field label="Khách hàng">{customer?.fullName}</Field>
                <Field label="Xe" wide>
                    {vehicle && [vehicle.name, vehicle.licensePlate].filter(Boolean).join(" · ")}
                </Field>
                <Field label="Ngày xảy ra">{surcharge.occurredAt && new Date(surcharge.occurredAt).toLocaleDateString("vi-VN")}</Field>
                {inactive && <Field label="Trạng thái">Không hoạt động</Field>}
                {surcharge.description && (
                    <div className="col-span-2">
                        <dt className="sr-only">Mô tả</dt>
                        <dd className="line-clamp-2 text-slate-300">{surcharge.description}</dd>
                    </div>
                )}
            </Fields>
            <RecordFooter>
                {surcharge.evidenceUrl ? (
                    <a
                        href={surcharge.evidenceUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="text-xs text-sky-300 hover:underline"
                    >
                        Xem ảnh bằng chứng
                    </a>
                ) : (
                    <span className="text-xs text-slate-400">Không có ảnh</span>
                )}
                <span className="shrink-0 whitespace-nowrap text-base font-semibold tabular-nums text-slate-100">
                    {surcharge.amount?.toLocaleString("vi-VN")} đ
                </span>
            </RecordFooter>
        </RecordCard>
    );
}
