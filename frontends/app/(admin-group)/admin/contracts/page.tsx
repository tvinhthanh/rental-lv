"use client";

import { useCallback, useEffect, useState } from "react";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { branchService } from "@/services/branch.service";
import { contractService, type ContractListParams } from "@/services/contract.service";
import ContractList from "@/components/contracts/contract-list";
import ContractDetail, { ContractDialog } from "@/components/contracts/contract-detail";

export default function AdminContractsPage() {
    const { data: user, isLoading } = useCurrentUser();
    const [branches, setBranches] = useState<{ id: string; name: string }[]>([]);
    const [branchId, setBranchId] = useState("");
    const [openId, setOpenId] = useState<string | null>(null);
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        branchService
            .getAll()
            .then((res: any) => setBranches(Array.isArray(res) ? res : res?.items ?? []))
            .catch(() => setBranches([]));
    }, []);

    const fetcher = useCallback((p: ContractListParams) => contractService.list({ ...p, branchId: branchId || undefined }), [branchId]);
    const refresh = useCallback(() => setReloadKey((k) => k + 1), []);
    const close = useCallback(() => setOpenId(null), []);

    if (isLoading) return null;
    if (!user || user.role !== "ADMIN") {
        return <p className="p-6 text-rose-300">Bạn không có quyền truy cập trang này.</p>;
    }

    return (
        <>
            <ContractList
                title="Hợp đồng thuê xe"
                subtitle="Toàn bộ hợp đồng của các chi nhánh. Hợp đồng được lập từ đơn đặt xe, ký trực tiếp với khách tại quầy."
                fetcher={fetcher}
                showBranch
                reloadKey={reloadKey}
                onOpen={(c) => setOpenId(c.id)}
                toolbar={
                    <select
                        value={branchId}
                        onChange={(e) => setBranchId(e.target.value)}
                        aria-label="Lọc theo chi nhánh"
                        className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                    >
                        <option value="">Tất cả chi nhánh</option>
                        {branches.map((b) => (
                            <option key={b.id} value={b.id}>
                                {b.name}
                            </option>
                        ))}
                    </select>
                }
            />
            {openId && (
                <ContractDialog onClose={close}>
                    <ContractDetail contractId={openId} onClose={close} onChanged={refresh} canDelete />
                </ContractDialog>
            )}
        </>
    );
}
