import React from "react";

/**
 * Logo thương hiệu dạng khối liền: dáng xe thể thao vẽ nét phía trên, chữ RENTAL vẽ tay phía dưới.
 * Màu lấy từ biến CSS --logo-ink (chữ, bánh xe) / --logo-accent (thân xe), định nghĩa trong
 * globals.css cho cả nền tối và html.light, nên bộ remap màu của chế độ sáng không làm sai logo.
 */

/** Dáng xe dùng chung cho logo đầy đủ, icon và favicon (hệ toạ độ 200 x 66). */
function CarMark() {
    return (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            <g stroke="var(--logo-accent, currentColor)" strokeWidth={4}>
                {/* Dáng thể thao động cơ sau: đuôi tròn, mui fastback dốc liền xuống đuôi,
                    kính trước dốc, capo thấp, chắn bùn trước nhô lên chỗ đèn tròn */}
                <path d="M16 29C13 26 14 21.5 22 19.5C40 15 60 5 92 4.5C108 4.3 116 7 126 13C140 13.5 152 14 160 14.5C166 12.5 172 13 176 16.5C183 19 188 22.5 188 29" />
                {/* Gầm xe với hai hốc bánh */}
                <path d="M16 29h20a12 12 0 0 1 24 0h86a12 12 0 0 1 24 0h18" />
                {/* Cửa kính hình giọt nước + trụ B */}
                <path d="M60 17.5C72 11 84 8.5 96 8.5C106 8.5 113 11 118 16C100 16.5 78 17 60 17.5Z" strokeWidth={3} />
                <path d="M100 8.8v7.5" strokeWidth={3} />
            </g>
            {/* Bánh xe */}
            <g stroke="var(--logo-ink, currentColor)" strokeWidth={4}>
                <circle cx="48" cy="30" r="6.5" />
                <circle cx="158" cy="30" r="6.5" />
            </g>
        </g>
    );
}

type LogoIconProps = {
    className?: string;
    /** Chiều cao (px). Mặc định 24. */
    height?: number;
    title?: string;
};

/** Chỉ dáng xe: dùng cho sidebar thu gọn, chỗ chật. */
export function LogoIcon({ className = "", height = 24, title }: LogoIconProps) {
    return (
        <svg
            viewBox="10 0 180 40"
            height={height}
            width={(height * 180) / 40}
            className={`brand-logo shrink-0 ${className}`}
            role={title ? "img" : undefined}
            aria-hidden={title ? undefined : true}
            aria-label={title}
        >
            <CarMark />
        </svg>
    );
}

type LogoProps = {
    /** Tên thương hiệu cho nhãn trợ năng (chữ vẽ trong logo luôn là RENTAL). */
    name?: string;
    /** "full" = xe + chữ, "icon" = chỉ dáng xe. */
    variant?: "full" | "icon";
    /** Chiều cao: sm (sidebar), md (header), lg (footer). */
    size?: "sm" | "md" | "lg";
    className?: string;
    /** Nhãn cho trình đọc màn hình, mặc định là name. */
    title?: string;
};

const HEIGHTS = { sm: 44, md: 42, lg: 56 } as const;

export default function Logo({ name = "RENTAL", variant = "full", size = "md", className = "", title }: LogoProps) {
    const label = title || name;
    const h = HEIGHTS[size];

    if (variant === "icon") {
        return <LogoIcon height={Math.round(h * 0.55)} title={label} className={className} />;
    }

    return (
        <svg
            viewBox="0 0 200 66"
            height={h}
            width={(h * 200) / 66}
            className={`brand-logo shrink-0 ${className}`}
            role="img"
            aria-label={label}
        >
            <CarMark />
            <WordMark />
        </svg>
    );
}

/**
 * Chữ RENTAL vẽ tay bằng nét: chữ rộng ngang, nét mảnh, góc sắc;
 * E có thanh giữa tách rời, A không gạch ngang (Λ) và mang màu nhấn.
 */
function WordMark() {
    return (
        <g fill="none" strokeWidth={2.8} strokeLinecap="butt" strokeLinejoin="miter">
            <g stroke="var(--logo-ink, currentColor)">
                {/* R */}
                <path d="M15.5 63V47.5H29C33.5 47.5 35.5 49.8 35.5 52.5S33.5 57.5 29 57.5H15.5M27.5 57.5L36 63" />
                {/* E */}
                <path d="M66 47.5H45.5V61.6H66M50 54.5H63" />
                {/* N */}
                <path d="M75.5 63V48L94.5 62V46" />
                {/* T */}
                <path d="M104 47.5H126M115 47.5V63" />
                {/* L */}
                <path d="M165.5 46V61.6H186" />
            </g>
            {/* Λ */}
            <path d="M134 63L145 47L156 63" stroke="var(--logo-accent, currentColor)" />
        </g>
    );
}
