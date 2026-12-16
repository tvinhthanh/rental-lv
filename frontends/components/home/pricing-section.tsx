"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import useEmblaCarousel from "embla-carousel-react";
import { ArrowRight, Car } from "lucide-react";
import { priceListService } from "@/services/price-list.service";
import { useFormatVND } from "@/hooks/useFormatVND";

type PriceList = {
    id: string;
    name: string;
    description?: string | null;
    imageUrl?: string | null;
    dailyRate: number;
    hourlyRate?: number | null;
    weekendRate?: number | null;
    isActive?: boolean;
};

const shortName = (name: string) => name.replace(/^Bảng giá\s+/i, "");

export default function PricingSection() {
    const [packages, setPackages] = useState<PriceList[]>([]);
    const [loading, setLoading] = useState(true);
    const { formatVND } = useFormatVND();
    const [emblaRef, embla] = useEmblaCarousel({ align: "start", containScroll: "trimSnaps" });
    const [snaps, setSnaps] = useState<number[]>([]);
    const [selected, setSelected] = useState(0);

    const sync = useCallback(() => {
        if (!embla) return;
        setSnaps(embla.scrollSnapList());
        setSelected(embla.selectedScrollSnap());
    }, [embla]);

    useEffect(() => {
        if (!embla) return;
        sync();
        embla.on("select", sync).on("reInit", sync);
        return () => {
            embla.off("select", sync).off("reInit", sync);
        };
    }, [embla, sync]);

    useEffect(() => {
        let cancelled = false;
        priceListService
            .getAll()
            .then((data: any) => {
                if (cancelled) return;
                const arr: PriceList[] = Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : [];
                // Cheapest first, so the deck reads as a price ladder.
                setPackages(arr.filter((p) => p.isActive !== false).sort((a, b) => a.dailyRate - b.dailyRate));
            })
            .catch((err) => console.error("Failed to load price lists:", err))
            .finally(() => !cancelled && setLoading(false));
        return () => {
            cancelled = true;
        };
    }, []);

    if (!loading && packages.length === 0) return null;

    return (
        <section className="py-16">
            <div className="mx-auto max-w-6xl px-4">
                <div className="mb-8 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
                    <div>
                        <h2 className="text-3xl font-bold text-slate-50">Giá thuê theo loại xe</h2>
                        <p className="mt-2 max-w-xl text-slate-400">
                            Giá đã gồm bảo hiểm cơ bản và hỗ trợ 24/7. Chọn một gói để xem các xe đang áp dụng giá đó.
                        </p>
                    </div>
                    <Link href="/user/cars" className="text-sm font-medium text-cyan-300 hover:underline">
                        Xem tất cả xe
                    </Link>
                </div>

                {loading ? (
                    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                        {[0, 1, 2, 3].map((i) => (
                            <div key={i} className="aspect-[5/7] animate-pulse rounded-2xl border border-slate-800 bg-slate-900" />
                        ))}
                    </div>
                ) : (
                    <>
                        {/* py/px give the hover lift and tilt room inside the clipped viewport */}
                        <div ref={emblaRef} className="-mx-2 overflow-hidden px-2 py-3">
                            <ul className="-ml-4 flex touch-pan-y">
                                {packages.map((p) => (
                                    <li key={p.id} className="min-w-0 shrink-0 grow-0 basis-[72%] pl-4 sm:basis-1/2 md:basis-1/3 lg:basis-1/4">
                                        <PlayingCard
                                            pkg={p}
                                            title={shortName(p.name)}
                                            formatVND={formatVND}
                                        />
                                    </li>
                                ))}
                            </ul>
                        </div>

                        {snaps.length > 1 && (
                            <div className="mt-6 flex justify-center gap-2" role="tablist" aria-label="Chuyển trang bảng giá">
                                {snaps.map((_, i) => (
                                    <button
                                        key={i}
                                        type="button"
                                        role="tab"
                                        aria-selected={i === selected}
                                        aria-label={`Trang ${i + 1}`}
                                        onClick={() => embla?.scrollTo(i)}
                                        className={`h-2.5 rounded-full border-0 p-0 transition-all ${
                                            i === selected ? "w-7 bg-cyan-500" : "w-2.5 bg-slate-600 hover:bg-slate-500"
                                        }`}
                                    />
                                ))}
                            </div>
                        )}
                    </>
                )}
            </div>
        </section>
    );
}

function PlayingCard({
    pkg,
    title,
    formatVND,
}: {
    pkg: PriceList;
    title: string;
    formatVND: (n: number) => string;
}) {
    return (
        <article className="group relative flex aspect-[5/7] flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 transition-transform duration-300 hover:-translate-y-2 hover:-rotate-1 hover:border-cyan-600">
            <div className="relative h-[42%] shrink-0 bg-slate-800">
                {pkg.imageUrl ? (
                    <img
                        src={pkg.imageUrl}
                        alt={`Xe thuộc gói ${title}`}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        loading="lazy"
                        decoding="async"
                    />
                ) : (
                    <div className="grid h-full place-items-center text-slate-600">
                        <Car className="h-12 w-12" aria-hidden />
                    </div>
                )}
            </div>

            <div className="flex flex-1 flex-col p-4">
                <div className="flex flex-1 flex-col items-center justify-center text-center">
                    <h3 className="text-base font-semibold text-slate-200">{title}</h3>
                    <p className="mt-1 text-2xl font-bold tabular-nums text-slate-50">{formatVND(pkg.dailyRate)}</p>
                    <p className="text-sm text-slate-400">mỗi ngày</p>

                    {(pkg.weekendRate || pkg.hourlyRate) && (
                        <dl className="mt-3 w-full space-y-0.5 border-t border-slate-800 pt-2 text-xs text-slate-400">
                            {pkg.weekendRate ? (
                                <div className="flex justify-between">
                                    <dt>Cuối tuần</dt>
                                    <dd className="tabular-nums text-slate-300">{formatVND(pkg.weekendRate)}</dd>
                                </div>
                            ) : null}
                            {pkg.hourlyRate ? (
                                <div className="flex justify-between">
                                    <dt>Theo giờ</dt>
                                    <dd className="tabular-nums text-slate-300">{formatVND(pkg.hourlyRate)}</dd>
                                </div>
                            ) : null}
                        </dl>
                    )}
                </div>

                <Link
                    href={`/user/cars?priceListId=${pkg.id}&status=AVAILABLE`}
                    className="mt-3 inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-cyan-500"
                >
                    Chọn xe ngay
                    <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
            </div>
        </article>
    );
}
