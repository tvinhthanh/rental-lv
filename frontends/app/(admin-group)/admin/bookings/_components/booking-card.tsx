import { getPlaceholderImage } from "@/lib/image-placeholder";
import { translateStatus } from "@/lib/utils";

/** Badge colour per booking status, so cancelled and completed bookings are told apart at a glance. */
const STATUS_BADGE: Record<string, string> = {
    PENDING: "bg-amber-500/10 text-amber-300 ring-amber-500/30",
    CONFIRMED: "bg-sky-500/10 text-sky-300 ring-sky-500/30",
    CONTRACTED: "bg-indigo-500/10 text-indigo-300 ring-indigo-500/30",
    ONGOING: "bg-cyan-500/10 text-cyan-300 ring-cyan-500/30",
    COMPLETED: "bg-emerald-500/10 text-emerald-300 ring-emerald-500/30",
    CANCELLED: "bg-rose-500/10 text-rose-300 ring-rose-500/30",
};

const day = (d?: string) => (d ? new Date(d).toLocaleDateString("vi-VN") : "—");

export default function BookingCard({ booking, onClick }: any) {
    const vehicle = booking.vehicle;
    const customer = booking.customer;
    const branch = booking.branch ?? vehicle?.branch;
    const image = Array.isArray(vehicle?.photos) && vehicle.photos.length > 0 ? vehicle.photos[0] : getPlaceholderImage();
    const specs = [vehicle?.licensePlate, vehicle?.vehicleType, vehicle?.seatCount && `${vehicle.seatCount} chỗ`, vehicle?.color]
        .filter(Boolean)
        .join(" · ");

    return (
        <button
            type="button"
            onClick={onClick}
            className="flex w-full flex-col rounded-xl border border-slate-800 bg-slate-900 text-left transition-colors hover:border-slate-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500"
        >
            <div className="flex items-start justify-between gap-3 px-4 pt-4">
                <div className="min-w-0">
                    <p className="truncate font-mono text-sm font-semibold text-slate-100" title={booking.bookingCode}>
                        {booking.bookingCode}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-400">
                        {customer?.fullName || "Khách lẻ"}
                        {customer?.phone ? ` · ${customer.phone}` : ""}
                    </p>
                </div>
                <span
                    className={`shrink-0 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_BADGE[booking.status] ?? STATUS_BADGE.PENDING}`}
                >
                    {translateStatus(booking.status, "booking")}
                </span>
            </div>

            <div className="flex gap-3 px-4 py-3">
                <img src={image} alt="" className="h-14 w-20 shrink-0 rounded-md object-cover" />
                <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-200">{vehicle?.name ?? "—"}</p>
                    <p className="mt-0.5 truncate text-xs text-slate-400" title={specs}>
                        {specs}
                    </p>
                </div>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 border-t border-slate-800 px-4 py-3 text-xs">
                <div>
                    <dt className="text-slate-400">Nhận xe</dt>
                    <dd className="mt-0.5 tabular-nums text-slate-200">{day(booking.pickupDate)}</dd>
                </div>
                <div>
                    <dt className="text-slate-400">Trả xe</dt>
                    <dd className="mt-0.5 tabular-nums text-slate-200">{day(booking.returnDate)}</dd>
                </div>
            </dl>

            <div className="mt-auto flex items-baseline justify-between gap-3 border-t border-slate-800 px-4 py-3">
                <span className="min-w-0 truncate text-xs text-slate-400" title={branch?.address}>
                    {branch?.name ?? "—"}
                </span>
                <span className="shrink-0 whitespace-nowrap text-base font-semibold tabular-nums text-slate-100">
                    {booking.totalAmount?.toLocaleString("vi-VN")} đ
                </span>
            </div>
        </button>
    );
}
