"use client";

import { useQuery } from "@tanstack/react-query";
import { userService } from "@/services/user.service";
import { authService } from "@/services/auth.service";

// Một query key duy nhất cho /auth/me, dùng chung bởi AuthProvider và useCurrentUser.
// Trước đây có 2 key ("auth/profile" và "current-user") nên mỗi trang gọi /auth/me 2 lần,
// và "current-user" (staleTime 0) còn gọi lại mỗi lần một trang admin/employee mount.
export const AUTH_PROFILE_QUERY_KEY = ["auth", "profile"] as const;

export async function fetchAuthProfile() {
    const token = authService.getToken();
    // Không gọi /auth/me khi chưa đăng nhập (tránh 401 thừa trên trang public)
    if (!token) return null;

    try {
        return await userService.me();
    } catch (e: any) {
        // Chỉ đăng xuất khi token thực sự bị từ chối. Lỗi mạng / backend đang restart
        // trước đây cũng xoá token → người dùng bị đăng xuất oan.
        const status = e?.statusCode ?? e?.status ?? e?.response?.status;
        if (status === 401 || status === 403 || /\b(401|403)\b|unauthorized/i.test(String(e?.message ?? ""))) {
            authService.logout();
            return null;
        }
        throw e;
    }
}

export function useCurrentUser() {
    return useQuery({
        queryKey: AUTH_PROFILE_QUERY_KEY,
        queryFn: fetchAuthProfile,
        retry: false,            // tránh loop nếu token sai
        refetchOnWindowFocus: false,
        staleTime: 5 * 60 * 1000,
    });

}
