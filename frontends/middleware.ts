import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Route gating for the UI only. The cookies are set by the browser (services/auth.service.ts), so a
 * user can forge `role`; the API checks the JWT and role on every request and is the real guard.
 * This keeps signed-out visitors and the wrong roles away from back-office screens.
 *
 * Must live at the project root (next to app/): Next.js ignores a middleware.ts inside app/.
 */

// Customer pages that need an account. The rest of /user (home, cars, contact, blog, membership
// plans...) is public so visitors can browse and leave a call-back request.
const CUSTOMER_PRIVATE = ["/user/bookings", "/user/invoices", "/user/profile", "/user/reviews"];

const startsWithSegment = (path: string, prefix: string) => path === prefix || path.startsWith(prefix + "/");

export function middleware(req: NextRequest) {
    const path = req.nextUrl.pathname;
    const token = req.cookies.get("accessToken")?.value;
    const role = req.cookies.get("role")?.value;

    const needsAdmin = startsWithSegment(path, "/admin");
    const needsEmployee = startsWithSegment(path, "/employee");
    const needsLogin = needsAdmin || needsEmployee || CUSTOMER_PRIVATE.some((p) => startsWithSegment(path, p));
    if (!needsLogin) return NextResponse.next();

    if (!token) {
        const url = new URL("/auth", req.url);
        url.searchParams.set("next", path);
        return NextResponse.redirect(url);
    }

    // Signed in with the wrong role: the root page sends each role to its own home.
    if ((needsAdmin && role !== "ADMIN") || (needsEmployee && role !== "EMPLOYEE")) {
        return NextResponse.redirect(new URL("/", req.url));
    }

    return NextResponse.next();
}

export const config = {
    matcher: ["/admin/:path*", "/employee/:path*", "/user/bookings/:path*", "/user/invoices/:path*", "/user/profile/:path*", "/user/reviews/:path*"],
};
