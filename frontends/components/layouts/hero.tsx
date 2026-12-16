"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { toWebP, getImageLoading } from "@/lib/image-utils";

export default function Hero() {
    const heroImages = [
        "/cars/camry.webp",
        "/cars/c300.webp",
        "/cars/luxa.webp",
        "https://images.unsplash.com/photo-1503736334956-4c8f8e92946d?auto=format&fit=crop&w=1600&q=80",
        "https://images.unsplash.com/photo-1542362567-b07e54358753?auto=format&fit=crop&w=1600&q=80"
    ];
    const [current, setCurrent] = useState(0);

    useEffect(() => {
        const id = setInterval(() => {
            setCurrent((prev) => (prev + 1) % heroImages.length);
        }, 4000);
        return () => clearInterval(id);
    }, [heroImages.length]);

    return (
        <section className="relative overflow-hidden bg-slate-950">
            {/* Fullwidth image section */}
            <div className="relative w-full h-[500px] md:h-[600px] lg:h-[700px]">
                {heroImages.map((src, idx) => (
                    <img
                        key={src}
                        src={toWebP(src)}
                        alt={`Xe nổi bật ${idx + 1}`}
                        className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-700 ${current === idx ? "opacity-100" : "opacity-0"}`}
                        loading={getImageLoading(idx === 0)}
                        decoding="async"
                    />
                ))}
                {/* Overlay gradient */}
                <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/70 to-transparent z-10" />
                <div className="absolute inset-0 bg-gradient-to-b from-transparent from-55% to-[var(--background)] z-10" />
                
                {/* Content overlay */}
                <div className="absolute inset-0 z-20 flex items-center">
                    <div className="max-w-6xl mx-auto px-4 w-full">
                        <div className="max-w-2xl space-y-5">
                            <div className="inline-flex items-center gap-2 border border-slate-700 bg-slate-900/70 text-slate-300 backdrop-blur-sm px-3 py-1 rounded-full text-xs uppercase tracking-[0.2em]">
                                RENTAL LV • CHUẨN HÃNG
                    </div>
                            <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold leading-tight bg-gradient-to-r from-indigo-700 to-cyan-600 dark:from-indigo-300 dark:to-cyan-300 bg-clip-text text-transparent">
                        Lái xe chuẩn Ford, đặt nhanh trong một chạm
                    </h1>
                            <p className="text-lg md:text-xl text-slate-200 max-w-xl">
                        Đội xe đời mới, bảo hiểm đầy đủ, hỗ trợ 24/7. Chọn xe, đặt lịch và nhận xe tại chi nhánh gần nhất.
                    </p>
                            <div className="flex flex-wrap gap-3 pt-2">
                        <Link
                            href="/user/cars"
                                    className="px-5 py-3 bg-slate-900/80 border border-slate-700 text-slate-50 backdrop-blur-sm font-semibold rounded-lg hover:bg-slate-800 hover:-translate-y-0.5 transition hover:shadow-xl"
                        >
                            Xem danh sách xe
                        </Link>
                        <Link
                            href="/user/bookings"
                                    className="px-5 py-3 bg-gradient-to-r from-indigo-600 to-cyan-500 hover:scale-[1.02] active:scale-[0.98] text-white font-semibold rounded-lg shadow-lg shadow-cyan-500/20 hover:shadow-xl transition"
                        >
                            Bắt đầu đặt xe
                        </Link>
                    </div>
                            <div className="flex flex-wrap gap-6 pt-4 text-sm font-medium text-slate-200">
                                <span>Xe mới 2022-2024</span>
                                <span>Bảo dưỡng định kỳ</span>
                                <span>Hỗ trợ 24/7</span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Carousel indicators */}
                <div className="absolute bottom-4 right-4 z-30 flex gap-2">
                    {heroImages.map((_, idx) => (
                        <span
                            key={idx}
                            className={`h-2 w-2 rounded-full transition ${current === idx ? "bg-slate-50" : "bg-slate-50/40"}`}
                        />
                    ))}
                </div>
            </div>
        </section>
    );
}
