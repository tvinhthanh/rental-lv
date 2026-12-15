import { Badge, Field, Fields, RecordActions, RecordCard, RecordFooter, RecordHeader } from "@/components/admin/record-card";

export default function CategoryCard({ category, onEdit, onDelete }: any) {
    return (
        <RecordCard>
            <RecordHeader
                media={
                    category.imageUrl ? <img src={category.imageUrl} alt="" className="h-12 w-16 shrink-0 rounded-md object-cover" /> : undefined
                }
                title={category.name || "—"}
                subtitle={<span className="font-mono">{category.code || "—"}</span>}
                badge={<Badge tone={category.isActive ? "green" : "neutral"}>{category.isActive ? "Hoạt động" : "Tạm ẩn"}</Badge>}
            />
            <Fields>
                <Field label="Đường dẫn">{category.slug && `/${category.slug}`}</Field>
                <Field label="Thứ tự hiển thị">
                    <span className="tabular-nums">{category.displayOrder ?? 0}</span>
                </Field>
                {category.description && (
                    <div className="col-span-2">
                        <dt className="sr-only">Mô tả</dt>
                        <dd className="line-clamp-2 text-slate-300">{category.description}</dd>
                    </div>
                )}
            </Fields>
            <RecordFooter>
                <RecordActions onEdit={() => onEdit(category)} onDelete={() => onDelete(category.id)} />
            </RecordFooter>
        </RecordCard>
    );
}
