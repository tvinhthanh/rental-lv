"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";
import type { ReactNode } from "react";

type Props = {
    children: ReactNode;
    attribute?: "class" | "data-theme";
    defaultTheme?: string;
    enableSystem?: boolean;
};

/**
 * next-themes puts "light" / "dark" on <html> via an inline script before paint
 * (no flash of wrong theme). Default follows the OS preference.
 * Theme state lives in this provider only: `children` is a stable element, so a
 * toggle re-renders just the components that call useTheme() (the toggle button).
 */
export function ThemeProvider({
    children,
    attribute = "class",
    defaultTheme = "system",
    enableSystem = true,
}: Props) {
    return (
        <NextThemesProvider
            attribute={attribute}
            defaultTheme={defaultTheme}
            enableSystem={enableSystem}
            disableTransitionOnChange
        >
            {children}
        </NextThemesProvider>
    );
}
