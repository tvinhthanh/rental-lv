import { Badge, Field, Fields, RecordActions, RecordCard, RecordFooter, RecordHeader, type Tone } from "@/components/admin/record-card";

const STATUS: Record<string, [string, Tone]> = {
    AVAILABLE: ["Sẵn sàng", "green"],
    RENTED: ["Đang thuê", "blue"],
    MAINTENANCE: ["Bảo trì", "amber"],
    OUT_OF_SERVICE: ["Ngừng hoạt động", "red"],
    UNAVAILABLE: ["Không khả dụng", "neutral"],
    INACTIVE: ["Ngừng hoạt động", "neutral"],
    RETIRED: ["Đã thanh lý", "neutral"],
    SOLD: ["Đã bán", "neutral"],
};

export default function VehicleCard({ vehicle, onEdit, onDelete }: any) {
    const [label, tone] = STATUS[vehicle.status] ?? [vehicle.status || "—", "neutral" as Tone];
    const image = vehicle.imageUrl || (Array.isArray(vehicle.photos) ? vehicle.photos[0] : undefined);

    return (
        <RecordCard>
            <RecordHeader
                media={image ? <img src={image} alt="" className="h-12 w-16 shrink-0 rounded-md object-cover" /> : undefined}
                title={vehicle.name || "—"}
                subtitle={<span className="font-mono">{vehicle.licensePlate || "Chưa có biển số"}</span>}
                badge={<Badge tone={tone}>{label}</Badge>}
            />
            <Fields>
                <Field label="Thương hiệu">{vehicle.brand?.name || vehicle.brandName}</Field>
                <Field label="Danh mục">{vehicle.category?.name || vehicle.categoryName}</Field>
                <Field label="Chi nhánh" wide>{vehicle.branch?.name || vehicle.branchName}</Field>
                {vehicle.year && <Field label="Năm sản xuất">{vehicle.year}</Field>}
                {vehicle.mileage !== undefined && vehicle.mileage !== null && (
                    <Field label="Số km">
                        <span className="tabular-nums">{vehicle.mileage.toLocaleString("vi-VN")} km</span>
                    </Field>
                )}
            </Fields>
            <RecordFooter>
                <span className="min-w-0 truncate text-xs text-slate-400">
                    {vehicle.overridePriceEnabled ? (
                        <>
                            Giá riêng{" "}
                            <span className="font-semibold tabular-nums text-slate-100">
                                {vehicle.overrideDailyRate?.toLocaleString("vi-VN")} đ/ngày
                            </span>
                        </>
                    ) : (
                        "Giá theo bảng giá"
                    )}
                </span>
                <RecordActions onEdit={() => onEdit(vehicle)} onDelete={() => onDelete(vehicle.id)} />
            </RecordFooter>
        </RecordCard>
    );
}
