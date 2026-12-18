"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useResetPassword } from "@/hooks/auth/use-auth";

/** Target of the emailed reset link: /auth/reset-password?token=... */
function ResetPasswordForm() {
    const router = useRouter();
    const token = useSearchParams().get("token") ?? "";
    const reset = useResetPassword();
    const [password, setPassword] = useState("");
    const [confirm, setConfirm] = useState("");

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (password.length < 6) {
            toast.error("Mật khẩu tối thiểu 6 ký tự");
            return;
        }
        if (password !== confirm) {
            toast.error("Mật khẩu nhập lại không khớp");
            return;
        }
        reset.mutate(
            { token, newPassword: password },
            {
                onSuccess: () => {
                    toast.success("Đã đặt lại mật khẩu, vui lòng đăng nhập");
                    router.replace("/auth");
                },
                onError: (err: any) => {
                    toast.error(err?.response?.data?.message || err?.message || "Không đặt lại được mật khẩu");
                },
            }
        );
    };

    return (
        <div className="w-[420px] relative">
            <form
                onSubmit={handleSubmit}
                className="relative z-10 p-6 rounded-xl bg-black/50 backdrop-blur-xl border border-white/10 shadow-[0_0_30px_rgba(0,0,0,0.45)]"
            >
                <h1 className="text-3xl font-extrabold mb-4 text-center bg-linear-to-r from-blue-300 to-purple-300 bg-clip-text text-transparent">
                    Đặt mật khẩu mới
                </h1>

                {!token ? (
                    <p className="text-center text-red-300 text-sm">
                        Liên kết không hợp lệ. Hãy yêu cầu gửi lại liên kết đặt lại mật khẩu.
                    </p>
                ) : (
                    <>
                        <label className="text-sm text-gray-200 mb-1 block">Mật khẩu mới</label>
                        <input
                            type="password"
                            autoComplete="new-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            disabled={reset.isPending}
                            className="w-full px-4 py-2 mb-4 rounded-lg bg-white/10 text-white border border-white/20 focus:border-purple-400 focus:outline-none"
                        />
                        <label className="text-sm text-gray-200 mb-1 block">Nhập lại mật khẩu</label>
                        <input
                            type="password"
                            autoComplete="new-password"
                            value={confirm}
                            onChange={(e) => setConfirm(e.target.value)}
                            disabled={reset.isPending}
                            className="w-full px-4 py-2 rounded-lg bg-white/10 text-white border border-white/20 focus:border-purple-400 focus:outline-none"
                        />
                        <button
                            type="submit"
                            disabled={reset.isPending}
                            className="mt-6 w-full py-3 rounded-lg bg-linear-to-r from-blue-500 to-purple-500 text-white font-bold disabled:opacity-50 cursor-pointer"
                        >
                            {reset.isPending ? "Đang lưu..." : "Đặt lại mật khẩu"}
                        </button>
                    </>
                )}

                <p
                    onClick={() => router.push("/auth")}
                    className="mt-6 text-center text-gray-300 hover:text-purple-300 cursor-pointer transition-colors"
                >
                    Quay lại đăng nhập
                </p>
            </form>
        </div>
    );
}

export default function ResetPasswordPage() {
    return (
        <Suspense fallback={null}>
            <ResetPasswordForm />
        </Suspense>
    );
}
