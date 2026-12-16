/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { vehicleService } from "@/services/vehicle.service";
import { branchService } from "@/services/branch.service";
import { priceListService } from "@/services/price-list.service";
import { useFormatVND } from "@/hooks/useFormatVND";
import { toWebP, getImageLoading } from "@/lib/image-utils";
import Link from "next/link";
import { getSocket } from "@/lib/socket";
import { useDebounce } from "@/hooks/ui/use-debounce";

interface VehicleItem {
    id: string;
    name: string;
    brand?: { name: string };
    model?: string;
    photos?: string[];
    licensePlate?: string;
    status: "AVAILABLE" | "MAINTENANCE" | "UNAVAILABLE";

    branchId: string;
    priceListId?: string;
    slug?: string;
    category?: { name: string };
    branch?: { name: string };
    priceList?: { dailyRate?: number };
}

interface Branch {
    id: string;
    name: string;
}

interface PriceList {
    id: string;
    name: string;
}

function CarsPageContent() {
    const searchParams = useSearchParams();
    const router = useRouter();
    const [vehicles, setVehicles] = useState<VehicleItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [branches, setBranches] = useState<Branch[]>([]);
    const [priceLists, setPriceLists] = useState<PriceList[]>([]);

    const [search, setSearch] = useState(searchParams.get("search") || "");
    const [branchId, setBranchId] = useState(searchParams.get("branchId") || "");
    const [brand, setBrand] = useState("");
    const [priceListId, setPriceListId] = useState(searchParams.get("priceListId") || "");
    const [status, setStatus] = useState(searchParams.get("status") || "");

    // Debounce search so typing does not fire an API request + router.replace per keystroke
    const debouncedSearch = useDebounce(search.trim(), 350) as string;

    const { formatVND } = useFormatVND();

    // SOCKET REALTIME UPDATES
    useEffect(() => {
        const socket = getSocket();
        if (!socket) return;

        const onStatusChanged = ({ id, status }: { id: string; status: any }) => {
            setVehicles(prev => prev.map(v => v.id === id ? { ...v, status } : v));
        };
        const onUpdated = (updatedVehicle: any) => {
            setVehicles(prev => prev.map(v => v.id === updatedVehicle.id ? { ...v, ...updatedVehicle } : v));
        };
        const onDeleted = ({ id }: { id: string }) => {
            setVehicles(prev => prev.filter(v => v.id !== id));
        };

        socket.on('vehicle:status-changed', onStatusChanged);
        socket.on('vehicle:updated', onUpdated);
        socket.on('vehicle:deleted', onDeleted);

        return () => {
            // Only remove our own handlers (shared socket)
            socket.off('vehicle:status-changed', onStatusChanged);
            socket.off('vehicle:updated', onUpdated);
            socket.off('vehicle:deleted', onDeleted);
        };
    }, []);

    // LOAD FILTER OPTIONS (once)
    useEffect(() => {
        let cancelled = false;
        Promise.all([branchService.getAll(), priceListService.getAll()])
            .then(([b, p]) => {
                if (cancelled) return;
                setBranches(Array.isArray(b?.items) ? b.items : Array.isArray(b) ? b : []);
                setPriceLists(Array.isArray(p?.items) ? p.items : Array.isArray(p) ? p : []);
            })
            .catch((err) => console.error("Load filter options failed:", err));
        return () => {
            cancelled = true;
        };
    }, []);

    // LOAD VEHICLES
    useEffect(() => {
        let cancelled = false;
        const params: any = {};
        if (debouncedSearch) params.search = debouncedSearch;
        if (branchId) params.branchId = branchId;
        if (status) params.status = status;
        if (priceListId) params.priceListId = priceListId;

        setLoading(true);
        setError(null);
        vehicleService
            .getAll(params)
            .then((v: any) => {
                if (cancelled) return;
                const vehicleItems: VehicleItem[] = Array.isArray(v?.items) ? v.items : Array.isArray(v) ? v : [];
                // Backend đã filter document rồi, chỉ filter photos để hiển thị
                setVehicles(vehicleItems.filter((x) => Boolean(x.photos?.length)));
            })
            .catch((err) => {
                if (cancelled) return;
                console.error("Load vehicles failed:", err);
                setError("Không thể tải danh sách xe. Vui lòng thử lại.");
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [debouncedSearch, branchId, status, priceListId]);

    const brands = useMemo(
        () => [...new Set(vehicles.map((c) => c.brand?.name).filter((x): x is string => Boolean(x)))],
        [vehicles]
    );

    // FILTER (derived, no extra render pass)
    const filtered = useMemo(() => {
        let list = vehicles;

        if (debouncedSearch) {
            const s = debouncedSearch.toLowerCase();
            list = list.filter(
                (x) =>
                    x.name.toLowerCase().includes(s) ||
                    x.licensePlate?.toLowerCase().includes(s) ||
                    x.model?.toLowerCase().includes(s)
            );
        }

        if (branchId) list = list.filter((x) => x.branchId === branchId);
        if (brand) list = list.filter((x) => x.brand?.name === brand);
        if (priceListId) list = list.filter((x) => x.priceListId === priceListId);
        if (status) list = list.filter((x) => x.status === status);

        const priority = {
            AVAILABLE: 1,
            MAINTENANCE: 2,
            UNAVAILABLE: 3,
        };

        return [...list].sort((a, b) => priority[a.status] - priority[b.status]);
    }, [debouncedSearch, branchId, brand, priceListId, status, vehicles]);

    // update query string when filters change
    useEffect(() => {
        const params = new URLSearchParams();
        if (debouncedSearch) params.set("search", debouncedSearch);
        if (branchId) params.set("branchId", branchId);
        if (status) params.set("status", status);
        if (priceListId) params.set("priceListId", priceListId);
        const qs = params.toString();
        const url = qs ? `/user/cars?${qs}` : "/user/cars";
        router.replace(url, { scroll: false });
    }, [debouncedSearch, branchId, status, priceListId, router]);

    const getStatusColor = (s: string) => {
        switch (s) {
            case "AVAILABLE":
                return "bg-green-600 text-white";
            case "MAINTENANCE":
                return "bg-yellow-500 text-black"; // white on yellow was ~1.9:1 contrast
            case "UNAVAILABLE":
                return "bg-red-600 text-white";
            default:
                return "bg-gray-500 text-white";
        }
    };

    return (
        <div className="max-w-7xl mx-auto p-6">
            <h1 className="text-3xl font-bold mb-8 text-center bg-gradient-to-r from-indigo-300 to-cyan-300 bg-clip-text text-transparent">Danh sách xe cho thuê</h1>

            {/* FILTERS */}
            <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mb-10">
                <input
                    placeholder="Tìm theo tên xe, biển số..."
                    className="input-dark border p-2 rounded"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                />

                <div className="relative">
                    <select
                        className="input-dark border p-2 rounded w-full appearance-none bg-slate-800 text-white pr-8 cursor-pointer"
                        value={branchId}
                        onChange={(e) => setBranchId(e.target.value)}
                    >
                        <option value="">Tất cả chi nhánh</option>
                        {branches.map((b) => (
                            <option key={b.id} value={b.id}>
                                {b.name}
                            </option>
                        ))}
                    </select>
                </div>

                <div className="relative">
                    <select
                        className="input-dark border p-2 rounded w-full appearance-none bg-slate-800 text-white pr-8 cursor-pointer"
                        value={brand}
                        onChange={(e) => setBrand(e.target.value)}
                    >
                        <option value="">Tất cả hãng xe</option>
                        {brands.map((b, i) => (
                            <option key={i} value={b}>
                                {b}
                            </option>
                        ))}
                    </select>
                </div>

                <div className="relative">
                    <select
                        className="input-dark border p-2 rounded w-full appearance-none bg-slate-800 text-white pr-8 cursor-pointer"
                        value={priceListId}
                        onChange={(e) => setPriceListId(e.target.value)}
                    >
                        <option value="">Tất cả bảng giá</option>
                        {priceLists.map((p) => (
                            <option key={p.id} value={p.id}>
                                {p.name}
                            </option>
                        ))}
                    </select>
                </div>

                <div className="relative">
                    <select
                        className="input-dark border p-2 rounded w-full appearance-none bg-slate-800 text-white pr-8 cursor-pointer"
                        value={status}
                        onChange={(e) => setStatus(e.target.value)}
                    >
                        <option value="">Tất cả trạng thái</option>
                        <option value="AVAILABLE">Sẵn sàng</option>
                        <option value="MAINTENANCE">Bảo dưỡng</option>
                        <option value="UNAVAILABLE">Không khả dụng</option>
                    </select>
                </div>
            </div>

            {/* RESULT LIST */}
            {error && (
                <div className="mb-6 p-4 rounded-lg border border-red-800 bg-red-950/40 text-red-300 text-sm">{error}</div>
            )}
            {loading && filtered.length === 0 && !error && (
                <div className="py-16 text-center text-slate-400">Đang tải danh sách xe...</div>
            )}
            {!loading && !error && filtered.length === 0 && (
                <div className="py-16 text-center text-slate-400">Không tìm thấy xe phù hợp với bộ lọc.</div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
                {filtered.map((car) => {
                    // Ưu tiên priceList, nếu không có thì dùng overridePrice
                    const price = car.priceList?.dailyRate
                        ? `${formatVND(car.priceList.dailyRate)} / ngày`
                        : (car as any).overridePriceEnabled && (car as any).overrideDailyRate
                        ? `${formatVND((car as any).overrideDailyRate)} / ngày`
                        : "Liên hệ";

                    return (
                        <div
                            key={car.id}
                            className="relative bg-slate-900 border border-slate-800 rounded-xl shadow-lg hover:shadow-xl transition"
                        >
                            <span
                                className={`absolute top-3 left-3 px-3 py-1 text-xs font-semibold rounded-full ${getStatusColor(
                                    car.status
                                )}`}
                            >
                                {car.status === "AVAILABLE" && "Sẵn sàng"}
                                {car.status === "MAINTENANCE" && "Bảo dưỡng"}
                                {car.status === "UNAVAILABLE" && "Hết xe"}
                            </span>

                            <img
                                src={toWebP(car.photos?.[0])}
                                alt={car.name}
                                className="w-full h-56 object-cover rounded-t-xl"
                                loading={getImageLoading(false)}
                                decoding="async"
                            />

                            <div className="p-4">
                                <h3 className="text-xl font-bold mb-1 text-white">{car.name}</h3>

                                <p className="text-blue-400 font-semibold mb-3">{price}</p>

                                <p className="text-sm text-slate-300 mb-2">
                                    Danh mục: {car.category?.name}
                                </p>

                                <p className="text-sm text-slate-300 mb-4">
                                    Chi nhánh: {car.branch?.name}
                                </p>

                                <p className="text-sm text-slate-300 mb-2">
                                    Hãng xe: {car.brand?.name}
                                </p>

                                <Link
                                    href={`/user/cars/${car.slug}`}
                                    className="block w-full text-center py-2.5 bg-gradient-to-r from-indigo-600 to-cyan-500 hover:scale-[1.02] active:scale-[0.98] text-white rounded-lg font-semibold shadow shadow-cyan-500/20 transition"
                                >
                                    Xem ngay
                                </Link>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

export default function CarsPage() {
    return (
        <Suspense fallback={<div className="p-6 text-gray-400">Đang tải danh sách xe...</div>}>
            <CarsPageContent />
        </Suspense>
    );
}
