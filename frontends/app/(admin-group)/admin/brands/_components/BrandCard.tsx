import { Badge, Field, Fields, RecordActions, RecordCard, RecordFooter, RecordHeader } from "@/components/admin/record-card";

export default function BrandCard({ brand, onEdit, onDelete }: any) {
    const active = brand.isActive !== false && brand.status !== false;

    return (
        <RecordCard>
            <RecordHeader
                media={
                    brand.logoUrl ? (
                        <img src={brand.logoUrl} alt="" className="h-10 w-10 shrink-0 rounded-md bg-white object-contain p-1" />
                    ) : undefined
                }
                title={brand.name || "—"}
                subtitle={brand.slug ? `/${brand.slug}` : undefined}
                badge={
                    <div className="flex shrink-0 flex-col items-end gap-1">
                        <Badge tone={active ? "green" : "neutral"}>{active ? "Hoạt động" : "Tạm ẩn"}</Badge>
                        {brand.isFeatured && <Badge tone="amber">Nổi bật</Badge>}
                    </div>
                }
            />
            {(brand.country || brand.websiteUrl || brand.description) && (
                <Fields>
                    {brand.country && <Field label="Quốc gia">{brand.country}</Field>}
                    {brand.websiteUrl && (
                        <Field label="Website" wide={!brand.country}>
                            <a
                                href={brand.websiteUrl}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="text-sky-300 hover:underline"
                            >
                                {brand.websiteUrl.replace(/^https?:\/\//, "")}
                            </a>
                        </Field>
                    )}
                    {brand.description && (
                        <div className="col-span-2">
                            <dt className="sr-only">Mô tả</dt>
                            <dd className="line-clamp-2 text-slate-300">{brand.description}</dd>
                        </div>
                    )}
                </Fields>
            )}
            <RecordFooter>
                <RecordActions onEdit={() => onEdit(brand)} onDelete={() => onDelete(brand.id)} />
            </RecordFooter>
        </RecordCard>
    );
}
