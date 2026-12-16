"use client";

import { useCallback, useEffect, useState } from "react";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { employeeService } from "@/services/employee.service";
import { customerService } from "@/services/customer.service";
import CustomerCard from "./_components/CustomerCard";

const PAGE_SIZE = 48;

export default function EmployeeCustomersPage() {
    const { data: user, isLoading: userLoading } = useCurrentUser();

    const [employee, setEmployee] = useState<any>(null);
    const [customers, setCustomers] = useState<any[]>([]);
    const [loadingEmployee, setLoadingEmployee] = useState(true);
    const [loadingCustomers, setLoadingCustomers] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [loadingMore, setLoadingMore] = useState(false);

    // Load employee
    useEffect(() => {
        if (userLoading) return;

        if (!user || user.role !== "EMPLOYEE") {
            setLoadingEmployee(false);
            return;
        }

        async function loadEmployee() {
            try {
                const res = await employeeService.getUser(user.id);
                setEmployee(res?.data || res);
            } catch (err) {
                console.error("Load employee failed:", err);
                setError("Không thể tải thông tin nhân viên");
            } finally {
                setLoadingEmployee(false);
            }
        }

        loadEmployee();
    }, [user, userLoading]);

    // Customers of this branch, grouped and paged on the server.
    const loadCustomers = useCallback(async (branchId: string, nextPage: number) => {
        try {
            if (nextPage === 1) setLoadingCustomers(true);
            else setLoadingMore(true);
            setError(null);
            const res: any = await customerService.getByBranch(branchId, { page: nextPage, limit: PAGE_SIZE });
            const data = res?.data ?? res;
            const items = data?.items ?? [];
            setCustomers((prev) => (nextPage === 1 ? items : [...prev, ...items]));
            setTotal(data?.total ?? items.length);
            setPage(nextPage);
        } catch (err) {
            console.error("Load customers failed:", err);
            setError("Không thể tải danh sách khách hàng");
        } finally {
            setLoadingCustomers(false);
            setLoadingMore(false);
        }
    }, []);

    useEffect(() => {
        if (employee?.branchId) loadCustomers(employee.branchId, 1);
    }, [employee?.branchId, loadCustomers]);

    // Guards
    if (userLoading || loadingEmployee) {
        return (
            <div className="min-h-screen bg-slate-950/90 text-gray-100 flex items-center justify-center">
                <div className="h-10 w-10 animate-spin rounded-full border-2 border-purple-500 border-t-transparent" />
            </div>
        );
    }

    if (!user || user.role !== "EMPLOYEE") {
        return (
            <div className="min-h-screen bg-slate-950/90 text-gray-100 p-6">
                <p className="text-red-400">Bạn không có quyền truy cập.</p>
            </div>
        );
    }

    if (!employee) {
        return (
            <div className="min-h-screen bg-slate-950/90 text-gray-100 p-6">
                <p className="text-red-400">Không tìm thấy thông tin nhân viên.</p>
            </div>
        );
    }

    if (!employee.branchId) {
        return (
            <div className="min-h-screen bg-slate-950/90 text-gray-100 p-6">
                <p className="text-yellow-400">Bạn chưa được phân chi nhánh.</p>
            </div>
        );
    }

    return (
        <div className="min-h-screen text-gray-100">
            <div className="mx-auto max-w-7xl px-4 py-8">
                {/* Header */}
                <div className="mb-6 flex items-center justify-between">
                    <div>
                        <h1 className="text-3xl font-extrabold tracking-wide text-white">
                            Danh Sách Khách Hàng
                        </h1>
                        <p className="mt-1 text-sm text-slate-400">
                            Chi nhánh: <span className="text-purple-400">{employee.branch?.name || employee.branchId}</span>
                        </p>
                    </div>

                    <div className="rounded-xl border border-slate-700 bg-slate-900/70 px-4 py-2 text-right">
                        <p className="text-xs uppercase text-slate-500">Tổng khách hàng</p>
                        <p className="text-lg font-semibold tabular-nums text-purple-400">
                            {total.toLocaleString("vi-VN")}
                        </p>
                    </div>
                </div>

                {error && (
                    <div className="mb-4 rounded-lg bg-red-900/30 border border-red-500/50 px-4 py-3 text-red-300">
                        {error}
                    </div>
                )}

                {/* Customers Grid */}
                {loadingCustomers ? (
                    <div className="flex justify-center items-center py-20">
                        <div className="h-10 w-10 animate-spin rounded-full border-2 border-purple-500 border-t-transparent" />
                    </div>
                ) : customers.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/60 py-12 text-center">
                        <p className="text-slate-400">Chưa có khách hàng nào trong hệ thống.</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5">
                        {customers.map((customer) => (
                            <CustomerCard
                                key={customer.id}
                                customer={customer}
                                onClick={() => {
                                    // Có thể mở modal hoặc navigate đến trang chi tiết
                                }}
                            />
                        ))}
                    </div>
                )}

                {!loadingCustomers && customers.length < total && (
                    <div className="mt-6 flex justify-center">
                        <button
                            type="button"
                            onClick={() => loadCustomers(employee.branchId, page + 1)}
                            disabled={loadingMore}
                            className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800 disabled:opacity-50"
                        >
                            {loadingMore ? "Đang tải..." : `Xem thêm (${(total - customers.length).toLocaleString("vi-VN")} khách)`}
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
