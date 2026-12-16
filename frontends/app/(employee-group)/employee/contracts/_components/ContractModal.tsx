"use client";

import { useEffect, useState } from "react";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { employeeService } from "@/services/employee.service";
import ContractDetail, { ContractDialog } from "@/components/contracts/contract-detail";
import RentalSteps from "./RentalSteps";

type ContractModalProps = {
    contract: { id: string };
    onClose: () => void;
    onRefresh?: () => void;
};

/** Employee view of a contract: the contract itself, then deposit and handover. */
export default function ContractModal({ contract, onClose, onRefresh }: ContractModalProps) {
    const { data: user } = useCurrentUser();
    const [staffName, setStaffName] = useState("");

    useEffect(() => {
        if (!user?.id) return;
        employeeService
            .getUser(user.id)
            .then((res: any) => setStaffName((res?.data || res)?.fullName || ""))
            .catch(() => setStaffName(""));
    }, [user?.id]);

    return (
        <ContractDialog onClose={onClose}>
            <ContractDetail contractId={contract.id} onClose={onClose} onChanged={onRefresh} staffName={staffName}>
                {(full, reload) => (
                    <RentalSteps
                        key={full.id}
                        contract={full}
                        onChanged={() => {
                            reload();
                        }}
                    />
                )}
            </ContractDetail>
        </ContractDialog>
    );
}
