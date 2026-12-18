import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AccessService, AuthUser } from '@/common/access/access';
import { createPrismaMock, PrismaMock } from '../helpers/prisma-mock';

const admin: AuthUser = { id: 'u-admin', email: 'a@x', role: 'ADMIN' };
const employee = (): AuthUser => ({ id: 'u-emp', email: 'e@x', role: 'EMPLOYEE' });
const customer: AuthUser = { id: 'u-cust', email: 'c@x', role: 'CUSTOMER' };

describe('AccessService branch scoping', () => {
    let prisma: PrismaMock;
    let access: AccessService;

    beforeEach(() => {
        prisma = createPrismaMock();
        access = new AccessService(prisma);
        prisma.employee.findFirst.mockResolvedValue({ branchId: 'BR1' });
    });

    it('admin is unlimited and never hits the DB', async () => {
        await expect(access.staffBranchId(admin)).resolves.toBeNull();
        await expect(access.assertBookingInStaffBranch(admin, 'b1')).resolves.toBeUndefined();
        await expect(access.assertStaffBranch(admin, 'ANY')).resolves.toBeUndefined();
        await expect(access.scopeStaffBranchId(admin, 'BR9')).resolves.toBe('BR9');
        await expect(access.scopeStaffBranchId(admin)).resolves.toBeUndefined();
        expect(prisma.employee.findFirst).not.toHaveBeenCalled();
        expect(prisma.booking.findUnique).not.toHaveBeenCalled();
    });

    it('employee is limited to their branch', async () => {
        const u = employee();
        await expect(access.staffBranchId(u)).resolves.toBe('BR1');
        await expect(access.assertStaffBranch(u, 'BR1')).resolves.toBeUndefined();
        await expect(access.assertStaffBranch(u, 'BR2')).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('scopeStaffBranchId pins employees to their own branch', async () => {
        await expect(access.scopeStaffBranchId(employee())).resolves.toBe('BR1');
        await expect(access.scopeStaffBranchId(employee(), 'BR1')).resolves.toBe('BR1');
        await expect(access.scopeStaffBranchId(employee(), 'BR2')).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('booking in branch via pickup branch or return branch', async () => {
        prisma.booking.findUnique.mockResolvedValueOnce({ branchId: 'BR1', returnBranchId: null });
        await expect(access.assertBookingInStaffBranch(employee(), 'b1')).resolves.toBeUndefined();
        prisma.booking.findUnique.mockResolvedValueOnce({ branchId: 'BR2', returnBranchId: 'BR1' });
        await expect(access.assertBookingInStaffBranch(employee(), 'b2')).resolves.toBeUndefined();
        prisma.booking.findUnique.mockResolvedValueOnce({ branchId: 'BR2', returnBranchId: 'BR3' });
        await expect(access.assertBookingInStaffBranch(employee(), 'b3')).rejects.toBeInstanceOf(ForbiddenException);
        prisma.booking.findUnique.mockResolvedValueOnce(null);
        await expect(access.assertBookingInStaffBranch(employee(), 'b4')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('employee without employee profile or branch is refused', async () => {
        prisma.employee.findFirst.mockResolvedValueOnce(null);
        await expect(access.staffBranchId(employee())).rejects.toBeInstanceOf(ForbiddenException);
        prisma.employee.findFirst.mockResolvedValueOnce({ branchId: null });
        await expect(access.assertBookingInStaffBranch(employee(), 'b1')).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('a failed lookup is not cached', async () => {
        const u = employee();
        prisma.employee.findFirst.mockResolvedValueOnce(null);
        await expect(access.staffBranchId(u)).rejects.toBeInstanceOf(ForbiddenException);
        await expect(access.staffBranchId(u)).resolves.toBe('BR1');
    });

    it('branch is looked up once per user object', async () => {
        const u = employee();
        await access.staffBranchId(u);
        await access.staffBranchId(u);
        expect(prisma.employee.findFirst).toHaveBeenCalledTimes(1);
    });

    it('non-staff roles are refused for staff scoping', async () => {
        await expect(access.staffBranchId(customer)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('contract / deposit / invoice resolve to their booking', async () => {
        prisma.contract.findUnique.mockResolvedValue({ bookingId: 'b1' });
        prisma.deposit.findUnique.mockResolvedValue({ bookingId: 'b1' });
        prisma.invoice.findUnique.mockResolvedValue({ bookingId: 'b1' });
        prisma.booking.findUnique.mockResolvedValue({ branchId: 'BR2', returnBranchId: null });
        await expect(access.assertContractInStaffBranch(employee(), 'k1')).rejects.toBeInstanceOf(ForbiddenException);
        await expect(access.assertDepositInStaffBranch(employee(), 'd1')).rejects.toBeInstanceOf(ForbiddenException);
        await expect(access.assertInvoiceInStaffBranch(employee(), 'i1')).rejects.toBeInstanceOf(ForbiddenException);
        prisma.booking.findUnique.mockResolvedValue({ branchId: 'BR1', returnBranchId: null });
        await expect(access.assertContractInStaffBranch(employee(), 'k1')).resolves.toBeUndefined();
        await expect(access.assertDepositInStaffBranch(employee(), 'd1')).resolves.toBeUndefined();
        await expect(access.assertInvoiceInStaffBranch(employee(), 'i1')).resolves.toBeUndefined();
    });

    it('vehicle and maintenance follow the vehicle branch', async () => {
        prisma.vehicle.findUnique.mockResolvedValue({ branchId: 'BR2' });
        prisma.maintenance.findUnique.mockResolvedValue({ vehicleId: 'v1' });
        await expect(access.assertVehicleInStaffBranch(employee(), 'v1')).rejects.toBeInstanceOf(ForbiddenException);
        await expect(access.assertMaintenanceInStaffBranch(employee(), 'm1')).rejects.toBeInstanceOf(ForbiddenException);
        await expect(access.assertVehicleInStaffBranch(admin, 'v1')).resolves.toBeUndefined();
    });

    describe('customer ownership', () => {
        it('customer may only reach their own booking; staff go through branch scoping', async () => {
            prisma.customer.findFirst.mockResolvedValue({ id: 'c1' });
            prisma.booking.findUnique.mockResolvedValueOnce({ customerId: 'c1' });
            await expect(access.assertOwnsBooking(customer, 'b1')).resolves.toBeUndefined();
            prisma.booking.findUnique.mockResolvedValueOnce({ customerId: 'c2' });
            await expect(access.assertOwnsBooking(customer, 'b2')).rejects.toBeInstanceOf(ForbiddenException);
            prisma.booking.findUnique.mockResolvedValueOnce({ branchId: 'BR2', returnBranchId: null });
            await expect(access.assertOwnsBooking(employee(), 'b3')).rejects.toBeInstanceOf(ForbiddenException);
        });

        it('scopeCustomerId pins customers to their profile', async () => {
            prisma.customer.findFirst.mockResolvedValue({ id: 'c1' });
            await expect(access.scopeCustomerId(customer, 'c2')).resolves.toBe('c1');
            await expect(access.scopeCustomerId(admin, 'c2')).resolves.toBe('c2');
            prisma.customer.findFirst.mockResolvedValue(null);
            await expect(access.scopeCustomerId(customer)).rejects.toBeInstanceOf(ForbiddenException);
        });
    });
});
