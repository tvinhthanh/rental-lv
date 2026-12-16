"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Eraser } from "lucide-react";

export type SignaturePadHandle = {
    /** PNG data URL trimmed to the ink, or null when nothing was drawn. */
    toDataURL: () => string | null;
    clear: () => void;
};

type Props = {
    label: string;
    onChange?: (hasInk: boolean) => void;
    ref?: Ref<SignaturePadHandle>;
};

const HEIGHT = 170;

/** Draw-with-finger/mouse signature box. Ink is dark on white so it prints the same on the PDF. */
export default function SignaturePad({ label, onChange, ref }: Props) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const drawing = useRef(false);
    const last = useRef<{ x: number; y: number } | null>(null);
    const [hasInk, setHasInk] = useState(false);
    const hasInkRef = useRef(false);

    // Size the backing store to the element (and the screen's pixel ratio) so strokes stay sharp.
    useEffect(() => {
        const canvas = canvasRef.current!;
        const fit = () => {
            const ratio = window.devicePixelRatio || 1;
            const width = canvas.offsetWidth;
            const snapshot = hasInkRef.current ? canvas.toDataURL() : null;
            canvas.width = width * ratio;
            canvas.height = HEIGHT * ratio;
            const ctx = canvas.getContext("2d")!;
            ctx.scale(ratio, ratio);
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.strokeStyle = "#0f172a";
            ctx.lineWidth = 2.2;
            if (snapshot) {
                const img = new Image();
                img.onload = () => ctx.drawImage(img, 0, 0, width, HEIGHT);
                img.src = snapshot;
            }
        };
        fit();
        window.addEventListener("resize", fit);
        return () => window.removeEventListener("resize", fit);
    }, []);

    const markInk = (v: boolean) => {
        hasInkRef.current = v;
        setHasInk(v);
        onChange?.(v);
    };

    const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
        const r = canvasRef.current!.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drawing.current = true;
        last.current = point(e);
        const ctx = canvasRef.current!.getContext("2d")!;
        ctx.beginPath();
        ctx.arc(last.current.x, last.current.y, 1.1, 0, Math.PI * 2);
        ctx.fillStyle = "#0f172a";
        ctx.fill();
        if (!hasInkRef.current) markInk(true);
    };
    const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (!drawing.current || !last.current) return;
        const p = point(e);
        const ctx = canvasRef.current!.getContext("2d")!;
        ctx.beginPath();
        ctx.moveTo(last.current.x, last.current.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        last.current = p;
    };
    const up = () => {
        drawing.current = false;
        last.current = null;
    };

    const clear = () => {
        const c = canvasRef.current!;
        c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
        markInk(false);
    };

    useImperativeHandle(ref, () => ({
        clear,
        toDataURL: () => {
            if (!hasInkRef.current) return null;
            const c = canvasRef.current!;
            const ctx = c.getContext("2d")!;
            const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
            let minX = width, minY = height, maxX = -1, maxY = -1;
            for (let y = 0; y < height; y++) {
                for (let x = 0; x < width; x++) {
                    if (data[(y * width + x) * 4 + 3] > 0) {
                        if (x < minX) minX = x;
                        if (x > maxX) maxX = x;
                        if (y < minY) minY = y;
                        if (y > maxY) maxY = y;
                    }
                }
            }
            if (maxX < 0) return null;
            const pad = 8;
            minX = Math.max(0, minX - pad);
            minY = Math.max(0, minY - pad);
            const w = Math.min(width, maxX + pad) - minX;
            const h = Math.min(height, maxY + pad) - minY;
            // Keep it small: at most 600 px wide is plenty for a printed signature.
            const scale = Math.min(1, 600 / w);
            const out = document.createElement("canvas");
            out.width = Math.round(w * scale);
            out.height = Math.round(h * scale);
            out.getContext("2d")!.drawImage(c, minX, minY, w, h, 0, 0, out.width, out.height);
            return out.toDataURL("image/png");
        },
    }));

    return (
        <div>
            <div className="mb-1.5 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-200">{label}</span>
                <button
                    type="button"
                    onClick={clear}
                    disabled={!hasInk}
                    className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200 disabled:opacity-40"
                >
                    <Eraser className="h-3.5 w-3.5" /> Ký lại
                </button>
            </div>
            {/* Literal white: the theme remaps --color-white, and the ink must sit on real paper white. */}
            <div className="relative overflow-hidden rounded-lg border border-slate-600" style={{ background: "#ffffff" }}>
                <canvas
                    ref={canvasRef}
                    aria-label={`Khung ký: ${label}`}
                    className="block w-full touch-none cursor-crosshair"
                    style={{ height: HEIGHT }}
                    onPointerDown={down}
                    onPointerMove={move}
                    onPointerUp={up}
                    onPointerCancel={up}
                    onPointerLeave={up}
                />
                {!hasInk && (
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-400">
                        Ký vào đây
                    </span>
                )}
                <span className="pointer-events-none absolute bottom-6 left-6 right-6 border-b border-dashed border-slate-300" />
            </div>
        </div>
    );
}
