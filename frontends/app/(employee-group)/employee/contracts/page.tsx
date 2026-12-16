"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { employeeService } from "@/services/employee.service";
import { branchService } from "@/services/branch.service";
import { contractService, type ContractListParams } from "@/services/contract.service";
import ContractList from "@/components/contracts/contract-list";
import ContractModal from "./_components/ContractModal";

function ContractsContent() {
    const { data: user, isLoading } = useCurrentUser();
    const searchParams = useSearchParams();
    const [employee, setEmployee] = useState<any | null>(null);
    const [employeeError, setEmployeeError] = useState<string | null>(null);
    const [branchName, setBranchName] = useState("");
    // Opened straight from the create page (?contractId=...).
    const [openId, setOpenId] = useState<string | null>(() => searchParams.get("contractId"));
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        if (!user?.id || user.role !== "EMPLOYEE") return;
        employeeService
            .getUser(user.id)
            .then((res: any) => {
                const emp = res?.data || res;
                setEmployee(emp);
                if (emp?.branchId) {
                    branchService
                        .get(emp.branchId)
                        .then((b: any) => setBranchName((b?.data || b)?.name ?? ""))
                        .catch(() => setBranchName(""));
                }
            })
            .catch(() => setEmployeeError("Không tải được thông tin nhân viên"));
    }, [user?.id, user?.role]);

    useEffect(() => {
        if (searchParams.get("contractId")) window.history.replaceState({}, "", "/employee/contracts");
    }, [searchParams]);

    const branchId: string | undefined = employee?.branchId;
    const fetcher = useCallback(
        (p: ContractListParams) => contractService.byBranch(branchId as string, p),
        [branchId],
    );
    const refresh = useCallback(() => setReloadKey((k) => k + 1), []);
    const close = useCallback(() => setOpenId(null), []);

    if (isLoading) return null;
    if (!user || user.role !== "EMPLOYEE") return <p className="p-6 text-rose-300">Bạn không có quyền truy cập trang này.</p>;
    if (employeeError) return <p className="p-6 text-rose-300">{employeeError}</p>;

    return (
        <>
            <ContractList
                title="Hợp đồng thuê xe"
                subtitle={
                    <>
                        <span className="text-slate-200">{branchName || "…"}</span> · Lập hợp đồng từ màn hình Đơn đặt xe.
                    </>
                }
                fetcher={branchId ? fetcher : null}
                reloadKey={reloadKey}
                onOpen={(c) => setOpenId(c.id)}
            />
            {openId && <ContractModal contract={{ id: openId }} onClose={close} onRefresh={refresh} />}
        </>
    );
}

export default function ContractsPage() {
    return (
        <Suspense fallback={null}>
            <ContractsContent />
        </Suspense>
    );
}
