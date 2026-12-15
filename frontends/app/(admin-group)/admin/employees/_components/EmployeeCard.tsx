import { Badge, Field, Fields, RecordActions, RecordCard, RecordFooter, RecordHeader, type Tone } from "@/components/admin/record-card";

const STATUS: Record<string, [string, Tone]> = {
    ACTIVE: ["Đang làm việc", "green"],
    ON_LEAVE: ["Nghỉ phép", "amber"],
    INACTIVE: ["Ngừng làm việc", "neutral"],
};

export default function EmployeeCard({ employee, onEdit, onDelete }: any) {
    const [label, tone] = STATUS[employee.status] ?? STATUS.ACTIVE;
    const role = [employee.position, employee.department].filter(Boolean).join(" · ");

    return (
        <RecordCard>
            <RecordHeader title={employee.fullName || "—"} subtitle={role || undefined} badge={<Badge tone={tone}>{label}</Badge>} />
            <Fields>
                <Field label="Điện thoại">{employee.phone && <span className="tabular-nums">{employee.phone}</span>}</Field>
                <Field label="Chi nhánh">{employee.branch?.name}</Field>
                <Field label="Email" wide>{employee.email}</Field>
                {employee.hireDate && <Field label="Ngày vào làm">{new Date(employee.hireDate).toLocaleDateString("vi-VN")}</Field>}
                {employee.salary ? (
                    <Field label="Lương">
                        <span className="tabular-nums">{employee.salary.toLocaleString("vi-VN")} đ</span>
                    </Field>
                ) : null}
            </Fields>
            <RecordFooter>
                <RecordActions onEdit={() => onEdit(employee)} onDelete={() => onDelete(employee.id)} />
            </RecordFooter>
        </RecordCard>
    );
}
