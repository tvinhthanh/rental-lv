"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { branchService } from "@/services/branch.service";
import { vehicleService } from "@/services/vehicle.service";
import { Search } from "lucide-react";

export default function QuickBooking() {
    const router = useRouter();
    const [branches, setBranches] = useState<any[]>([]);
    const [keyword, setKeyword] = useState("");
    const [branchId, setBranchId] = useState("");
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        async function load() {
            try {
                setLoading(true);
                const res = await branchService.getAll();
                const items = Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : [];
                setBranches(items);
            } catch (err) {
                console.error("Load branches failed", err);
                // Set empty array on error to prevent UI breakage
                setBranches([]);
            } finally {
                setLoading(false);
            }
        }
        load();
    }, []);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const params = new URLSearchParams();
        if (keyword.trim()) params.append("search", keyword.trim());
        if (branchId) params.append("branchId", branchId);
        params.append("status", "AVAILABLE");
        router.push(`/user/cars?${params.toString()}`);
    };

    return (
        <section className="relative z-20 mx-auto -mt-16 max-w-6xl px-4 md:-mt-20">
            {/* Solid surface: half of it sits on the hero photo and half on the page, so it must not be translucent. */}
            <div className="rounded-2xl border border-slate-700 bg-slate-900 p-4 md:p-5">
                <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 md:grid-cols-[1.2fr_1fr_auto] md:items-end">
                    <label className="flex flex-col gap-1.5">
                        <span className="text-sm font-medium text-slate-300">Bạn muốn thuê xe gì?</span>
                        <input
                            type="search"
                            className="w-full"
                            placeholder="Tên xe, mẫu xe hoặc biển số"
                            value={keyword}
                            onChange={(e) => setKeyword(e.target.value)}
                        />
                    </label>
                    <label className="flex flex-col gap-1.5">
                        <span className="text-sm font-medium text-slate-300">Nhận xe tại</span>
                        <select className="w-full" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                            <option value="">Tất cả chi nhánh</option>
                            {branches.map((b) => (
                                <option key={b.id} value={b.id}>{b.name}</option>
                            ))}
                        </select>
                    </label>
                    <button type="submit" className="h-[2.6rem] w-full whitespace-nowrap md:w-auto" disabled={loading}>
                        <Search className="h-4 w-4" aria-hidden />
                        {loading ? "Đang tải..." : "Tìm xe trống"}
                    </button>
                </form>
            </div>
        </section>
    );
}
