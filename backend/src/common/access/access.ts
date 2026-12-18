import { ForbiddenException, Global, Injectable, Module, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';

/** Every account role. DTOs, guards and the admin UI use only these (no STAFF / USER). */
export const ROLES = ['ADMIN', 'EMPLOYEE', 'CUSTOMER'] as const;
export type Role = (typeof ROLES)[number];

export const STAFF_ROLES = ['ADMIN', 'EMPLOYEE'] as const;

export interface AuthUser {
    id: string;
    email: string;
    role: string;
}

export const isStaff = (user?: AuthUser | null) => !!user && (STAFF_ROLES as readonly string[]).includes(user.role);
export const isAdmin = (user?: AuthUser | null) => user?.role === 'ADMIN';

/**
 * Ownership checks for customer-facing routes: staff see everything,
 * everyone else only the records tied to their own Customer profile.
 */
@Injectable()
export class AccessService {
    constructor(private readonly prisma: PrismaService) { }

    /** Customer id of the logged-in user, or null if they have no customer profile yet. */
    async customerIdOf(user: AuthUser): Promise<string | null> {
        const c = await this.prisma.customer.findFirst({ where: { userId: user.id }, select: { id: true } });
        return c?.id ?? null;
    }

    /** For list endpoints: staff keep their filter; customers are pinned to their own id. */
    async scopeCustomerId(user: AuthUser, requested?: string): Promise<string | undefined> {
        if (isStaff(user)) return requested;
        const own = await this.customerIdOf(user);
        if (!own) throw new ForbiddenException('No customer profile for this account');
        return own;
    }

    assertSelfOrStaff(user: AuthUser, userId: string) {
        if (!isStaff(user) && user.id !== userId) throw new ForbiddenException();
    }

    async assertOwnsCustomer(user: AuthUser, customerId: string) {
        if (isStaff(user)) return;
        if ((await this.customerIdOf(user)) !== customerId) throw new ForbiddenException();
    }

    /** Customers: their own booking. Staff: a booking of their branch (admins: any). */
    async assertOwnsBooking(user: AuthUser, bookingId: string) {
        if (isStaff(user)) return this.assertBookingInStaffBranch(user, bookingId);
        const b = await this.prisma.booking.findUnique({ where: { id: bookingId }, select: { customerId: true } });
        if (!b) throw new NotFoundException('Booking not found');
        await this.assertOwnsCustomer(user, b.customerId);
    }

    /** Customers: their own invoice. Staff: an invoice of their branch (admins: any). */
    async assertOwnsInvoice(user: AuthUser, invoiceId: string) {
        if (isStaff(user)) return this.assertInvoiceInStaffBranch(user, invoiceId);
        const inv = await this.prisma.invoice.findUnique({ where: { id: invoiceId }, select: { customerId: true } });
        if (!inv) throw new NotFoundException('Invoice not found');
        await this.assertOwnsCustomer(user, inv.customerId);
    }

    // ---- Branch scoping for staff: ADMIN sees every branch, EMPLOYEE only their own. ----

    /** Looked up once per request (the guard puts one user object on the request). */
    private readonly branchCache = new WeakMap<AuthUser, Promise<string>>();

    /**
     * Branch an employee is limited to; null for ADMIN (no limit).
     * An EMPLOYEE without an employee profile or branch is refused outright.
     */
    async staffBranchId(user: AuthUser): Promise<string | null> {
        if (isAdmin(user)) return null;
        if (user?.role !== 'EMPLOYEE') throw new ForbiddenException('Chỉ nhân viên hoặc quản trị viên được thực hiện thao tác này');
        let p = this.branchCache.get(user);
        if (!p) {
            p = this.prisma.employee
                .findFirst({ where: { userId: user.id, status: 'ACTIVE' }, select: { branchId: true } })
                .then((e) => {
                    if (!e?.branchId) throw new ForbiddenException('Tài khoản nhân viên chưa được gán chi nhánh, không thể thao tác');
                    return e.branchId;
                });
            this.branchCache.set(user, p);
            p.catch(() => this.branchCache.delete(user));
        }
        return p;
    }

    /** Staff route that takes a branch id: an employee may only use their own branch. */
    async assertStaffBranch(user: AuthUser, branchId: string) {
        const own = await this.staffBranchId(user);
        if (own && own !== branchId) throw new ForbiddenException('Bạn chỉ được thao tác trên dữ liệu của chi nhánh mình');
    }

    /**
     * For staff list endpoints with an optional `branchId` filter: admins keep their filter,
     * employees are pinned to their own branch (asking for another one is refused).
     */
    async scopeStaffBranchId(user: AuthUser, requested?: string): Promise<string | undefined> {
        const own = await this.staffBranchId(user);
        if (!own) return requested;
        if (requested && requested !== own) throw new ForbiddenException('Bạn chỉ được thao tác trên dữ liệu của chi nhánh mình');
        return own;
    }

    /** A booking is within an employee's branch if it is picked up or returned there. */
    async assertBookingInStaffBranch(user: AuthUser, bookingId: string) {
        const own = await this.staffBranchId(user);
        if (!own) return;
        if (!bookingId) throw new NotFoundException('Booking not found');
        const b = await this.prisma.booking.findUnique({ where: { id: bookingId }, select: { branchId: true, returnBranchId: true } });
        if (!b) throw new NotFoundException('Booking not found');
        if (b.branchId !== own && b.returnBranchId !== own) {
            throw new ForbiddenException('Đơn đặt xe này thuộc chi nhánh khác, bạn không có quyền thao tác');
        }
    }

    async assertContractInStaffBranch(user: AuthUser, contractId: string) {
        if (!(await this.staffBranchId(user))) return;
        if (!contractId) throw new NotFoundException('Contract not found');
        const c = await this.prisma.contract.findUnique({ where: { id: contractId }, select: { bookingId: true } });
        if (!c) throw new NotFoundException('Contract not found');
        await this.assertBookingInStaffBranch(user, c.bookingId);
    }

    async assertDepositInStaffBranch(user: AuthUser, depositId: string) {
        if (!(await this.staffBranchId(user))) return;
        if (!depositId) throw new NotFoundException('Deposit not found');
        const d = await this.prisma.deposit.findUnique({ where: { id: depositId }, select: { bookingId: true } });
        if (!d) throw new NotFoundException('Deposit not found');
        await this.assertBookingInStaffBranch(user, d.bookingId);
    }

    async assertDepositDetailInStaffBranch(user: AuthUser, detailId: string) {
        if (!(await this.staffBranchId(user))) return;
        if (!detailId) throw new NotFoundException('Deposit detail not found');
        const d = await this.prisma.depositDetail.findUnique({ where: { id: detailId }, select: { depositId: true } });
        if (!d) throw new NotFoundException('Deposit detail not found');
        await this.assertDepositInStaffBranch(user, d.depositId);
    }

    async assertInvoiceInStaffBranch(user: AuthUser, invoiceId: string) {
        if (!(await this.staffBranchId(user))) return;
        if (!invoiceId) throw new NotFoundException('Invoice not found');
        const inv = await this.prisma.invoice.findUnique({ where: { id: invoiceId }, select: { bookingId: true } });
        if (!inv) throw new NotFoundException('Invoice not found');
        await this.assertBookingInStaffBranch(user, inv.bookingId);
    }

    /** A vehicle belongs to the branch it is stationed at. */
    async assertVehicleInStaffBranch(user: AuthUser, vehicleId: string) {
        const own = await this.staffBranchId(user);
        if (!own) return;
        if (!vehicleId) throw new NotFoundException('Vehicle not found');
        const v = await this.prisma.vehicle.findUnique({ where: { id: vehicleId }, select: { branchId: true } });
        if (!v) throw new NotFoundException('Vehicle not found');
        if (v.branchId !== own) throw new ForbiddenException('Xe này thuộc chi nhánh khác, bạn không có quyền thao tác');
    }

    async assertMaintenanceInStaffBranch(user: AuthUser, maintenanceId: string) {
        if (!(await this.staffBranchId(user))) return;
        if (!maintenanceId) throw new NotFoundException('Maintenance not found');
        const m = await this.prisma.maintenance.findUnique({ where: { id: maintenanceId }, select: { vehicleId: true } });
        if (!m) throw new NotFoundException('Maintenance not found');
        await this.assertVehicleInStaffBranch(user, m.vehicleId);
    }
}

@Global()
@Module({ providers: [AccessService], exports: [AccessService] })
export class AccessModule { }
