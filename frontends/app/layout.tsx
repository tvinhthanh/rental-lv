import type { Metadata } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import "./globals.css";

import Header from "@/components/layouts/header";
import Footer from "@/components/layouts/footer";

import { ThemeProvider } from "@/providers/theme-provider";
import { ReduxProvider } from "@/providers/redux-provider";
import { QueryProvider } from "@/providers/query-provider";
import { AuthProvider } from "@/hooks/auth/use-auth";
import { SettingsProvider } from "@/contexts/SettingsContext";
import { Toaster } from "@/components/ui/toaster";
import GlobalLoading from "@/components/common/global-loading";
import { SocketProvider } from "@/providers/socket-provider";
import CustomerChatWidget from "@/components/chat/CustomerChatWidget";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-be-vietnam-pro",
});

export const metadata: Metadata = {
  title: "Rental System",
  description: "Car Rental Platform using Next.js 16",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={beVietnamPro.variable} suppressHydrationWarning>
      <body className="bg-background text-foreground font-sans antialiased">

        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <ReduxProvider>
            <QueryProvider>
              <SettingsProvider>
                <AuthProvider>
                  <SocketProvider>
                  <Header />
                  <GlobalLoading />
                  <main className="min-h-screen">
                    {children}
                  </main>
                  <Footer />
                  <Toaster />
                  <CustomerChatWidget />
                  </SocketProvider>
                </AuthProvider>
              </SettingsProvider>
            </QueryProvider>
          </ReduxProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
