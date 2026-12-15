import type { ReactNode } from "react";

/**
 * Building blocks for the admin list cards (vehicles, brands, categories, employees, surcharges, payments).
 * One flat surface per record: no gradients, glows or nested panels; colour is kept for status only.
 */

export const TONES = {
    green: "bg-emerald-500/10 text-emerald-300 ring-emerald-500/30",
    blue: "bg-sky-500/10 text-sky-300 ring-sky-500/30",
    amber: "bg-amber-500/10 text-amber-300 ring-amber-500/30",
    red: "bg-rose-500/10 text-rose-300 ring-rose-500/30",
    indigo: "bg-indigo-500/10 text-indigo-300 ring-indigo-500/30",
    neutral: "bg-slate-500/10 text-slate-300 ring-slate-500/30",
} as const;
export type Tone = keyof typeof TONES;

export function RecordCard({ children, onClick }: { children: ReactNode; onClick?: () => void }) {
    const cls =
        "flex w-full flex-col rounded-xl border border-slate-800 bg-slate-900 text-left transition-colors hover:border-slate-600";
    return onClick ? (
        <div
            role="button"
            tabIndex={0}
            onClick={onClick}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onClick())}
            className={`${cls} cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500`}
        >
            {children}
        </div>
    ) : (
        <div className={cls}>{children}</div>
    );
}

export function RecordHeader({ title, subtitle, badge, media }: { title: ReactNode; subtitle?: ReactNode; badge?: ReactNode; media?: ReactNode }) {
    // Title gets the full width (up to two lines); identifier and status share the second line,
    // so a long status label never squeezes the name down to a few characters.
    return (
        <div className="flex gap-3 px-4 pt-4">
            {media}
            <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-sm font-semibold leading-snug text-slate-100">{title}</p>
                <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-xs text-slate-400">{subtitle}</span>
                    {badge}
                </div>
            </div>
        </div>
    );
}

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
    return (
        <span className={`shrink-0 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[tone]}`}>
            {children}
        </span>
    );
}

/** Label/value pairs in a two-column grid, separated from the header by a rule instead of boxes. */
export function Fields({ children }: { children: ReactNode }) {
    return <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 px-4 py-3 text-xs">{children}</dl>;
}

export function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
    return (
        <div className={`min-w-0 ${wide ? "col-span-2" : ""}`}>
            <dt className="text-slate-400">{label}</dt>
            <dd className="mt-0.5 truncate text-slate-200">{children ?? "—"}</dd>
        </div>
    );
}

export function RecordFooter({ children }: { children: ReactNode }) {
    return <div className="mt-auto flex items-center justify-between gap-3 border-t border-slate-800 px-4 py-3">{children}</div>;
}

/** Edit/Delete as quiet secondary actions; the destructive one is only red on hover. */
export function RecordActions({ onEdit, onDelete }: { onEdit?: () => void; onDelete?: () => void }) {
    const base = "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors";
    return (
        <div className="ml-auto flex gap-2">
            {onEdit && (
                <button
                    type="button"
                    onClick={(e) => (e.stopPropagation(), onEdit())}
                    className={`${base} border-slate-700 text-slate-200 hover:border-slate-500 hover:bg-slate-800`}
                >
                    Sửa
                </button>
            )}
            {onDelete && (
                <button
                    type="button"
                    onClick={(e) => (e.stopPropagation(), onDelete())}
                    className={`${base} border-slate-700 text-slate-300 hover:border-rose-500/60 hover:bg-rose-500/10 hover:text-rose-300`}
                >
                    Xóa
                </button>
            )}
        </div>
    );
}
