import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { VehicleService } from '@/modules/vehicle/vehicle.service';
import { HandoverService } from '@/modules/handover/handover.service';
import { DashboardService } from '@/modules/dashboard/dashboard.service';
import { ReviewController } from '@/modules/review/review.controller';
import { ReviewService } from '@/modules/review/review.service';
import { BlogService } from '@/modules/blog/blog.service';
import { PageService } from '@/modules/page/page.service';
import { VehicleDocumentController } from '@/modules/vehicle-document/vehicle-document.controller';
import { VehicleDocumentService } from '@/modules/vehicle-document/vehicle-document.service';
import { BranchService } from '@/modules/branch/branch.service';
import { CustomerService } from '@/modules/customer/customer.service';
import { VehicleCategoryService } from '@/modules/vehicle-category/vehicle-category.service';
import { auditMock, createPrismaMock, PrismaMock } from '../helpers/prisma-mock';

const redisMock = () => ({ get: jest.fn(async () => null), set: jest.fn(async () => undefined), getClient: () => null }) as any;
const gatewayMock = () => ({ emitToAll: jest.fn() }) as any;

describe('VehicleService status and delete (items 8, 16)', () => {
    let prisma: PrismaMock;
    let service: VehicleService;
    beforeEach(() => {
        prisma = createPrismaMock();
        service = new VehicleService(prisma, auditMock(), redisMock(), gatewayMock(), { record: jest.fn() } as any);
        prisma.vehicle.findUnique.mockResolvedValue({ id: 'v1', status: 'AVAILABLE' });
    });

    it.each(['BANANA', 'RENTED', 'MAINTENANCE'])('refuses status %s by hand', async (s) => {
        await expect(service.updateStatus('v1', s)).rejects.toBeInstanceOf(BadRequestException);
        expect(prisma.vehicle.update).not.toHaveBeenCalled();
    });

    it('refuses a hold while the car is out', async () => {
        prisma.booking.findMany.mockResolvedValue([{ handover: { id: 'h' }, returnReport: null }]);
        await expect(service.updateStatus('v1', 'UNAVAILABLE')).rejects.toBeInstanceOf(ConflictException);
    });

    it('refuses a hold while a signed booking has not ended', async () => {
        prisma.booking.findFirst.mockResolvedValue({ bookingCode: 'BKG-1', status: 'CONTRACTED' });
        await expect(service.updateStatus('v1', 'RETIRED')).rejects.toBeInstanceOf(ConflictException);
    });

    it('AVAILABLE on a car that is out stores RENTED (derived)', async () => {
        prisma.vehicle.findUnique.mockResolvedValue({ id: 'v1', status: 'UNAVAILABLE' });
        prisma.booking.findMany.mockResolvedValue([{ handover: { id: 'h' }, returnReport: null }]);
        await service.updateStatus('v1', 'AVAILABLE');
        expect(prisma.vehicle.update).toHaveBeenCalledWith({ where: { id: 'v1' }, data: { status: 'RENTED' } });
    });

    it('delete is refused (409) with a CONTRACTED booking', async () => {
        prisma.booking.findFirst.mockResolvedValue({ bookingCode: 'BKG-2', status: 'CONTRACTED' });
        await expect(service.delete('v1')).rejects.toBeInstanceOf(ConflictException);
        expect(prisma.booking.findFirst.mock.calls[0][0].where.status.in).toContain('CONTRACTED');
    });

    it('delete retires a car with history instead of failing', async () => {
        prisma.maintenance.count.mockResolvedValue(5);
        const res: any = await service.delete('v1');
        expect(res.retired).toBe(true);
        expect(prisma.vehicle.update).toHaveBeenCalledWith({ where: { id: 'v1' }, data: { status: 'RETIRED' } });
        expect(prisma.vehicle.delete).not.toHaveBeenCalled();
    });

    it('delete removes a car without history together with its documents', async () => {
        await service.delete('v1');
        expect(prisma.vehicleDocument.deleteMany).toHaveBeenCalledWith({ where: { vehicleId: 'v1' } });
        expect(prisma.vehicle.delete).toHaveBeenCalledWith({ where: { id: 'v1' } });
    });

    it('public list hides retired cars and trims documents', async () => {
        prisma.vehicleDocument.findMany.mockResolvedValue([]);
        await service.findAll({ skipDocumentCheck: 'false' } as any);
        const args = prisma.vehicle.findMany.mock.calls[0][0];
        expect(args.where.status).toEqual({ notIn: ['INACTIVE', 'RETIRED', 'SOLD'] });
        expect(args.include.vehicleDocuments.select).toEqual({ id: true, docType: true, documentName: true, issuedAt: true, expiresAt: true });
    });
});

describe('HandoverService (item 8)', () => {
    it('moves the booking to ONGOING and the car to RENTED', async () => {
        const prisma = createPrismaMock();
        const service = new HandoverService(prisma, auditMock());
        prisma.booking.findUnique.mockResolvedValue({
            id: 'b1', vehicleId: 'v1', status: 'CONTRACTED', deposit: { id: 'd' }, contract: { status: 'SIGNED' }, vehicle: { status: 'AVAILABLE' },
        });
        prisma.handover.findUnique.mockResolvedValue(null);
        prisma.vehicle.findUnique.mockResolvedValue({ status: 'AVAILABLE' });
        prisma.booking.findMany.mockResolvedValue([{ handover: { id: 'new-id' }, returnReport: null }]);
        prisma.vehicleDocument.findMany.mockResolvedValue([{ docType: 'REGISTRATION', expiresAt: null }, { docType: 'INSURANCE', expiresAt: null }]);
        await service.create({ bookingId: 'b1' } as any);
        expect(prisma.booking.updateMany).toHaveBeenCalledWith({ where: { id: 'b1', status: 'CONTRACTED' }, data: { status: 'ONGOING' } });
        expect(prisma.vehicle.update).toHaveBeenCalledWith({ where: { id: 'v1' }, data: { status: 'RENTED' } });
    });

    it('refuses to hand over a car whose insurance runs out before the return date', async () => {
        const prisma = createPrismaMock();
        const service = new HandoverService(prisma, auditMock());
        const returnDate = new Date(Date.now() + 5 * 864e5);
        prisma.booking.findUnique.mockResolvedValue({
            id: 'b1', vehicleId: 'v1', status: 'CONTRACTED', returnDate, deposit: { id: 'd' }, contract: { status: 'SIGNED' }, vehicle: { status: 'AVAILABLE' },
        });
        prisma.handover.findUnique.mockResolvedValue(null);
        prisma.vehicleDocument.findMany.mockResolvedValue([
            { docType: 'REGISTRATION', expiresAt: null },
            { docType: 'INSURANCE', expiresAt: new Date(Date.now() + 2 * 864e5) },
        ]);
        await expect(service.create({ bookingId: 'b1' } as any)).rejects.toThrow('giấy tờ');
        expect(prisma.booking.updateMany).not.toHaveBeenCalled();
    });

    it('refuses to hand over a car in MAINTENANCE', async () => {
        const prisma = createPrismaMock();
        const service = new HandoverService(prisma, auditMock());
        prisma.booking.findUnique.mockResolvedValue({
            id: 'b1', vehicleId: 'v1', status: 'CONTRACTED', deposit: { id: 'd' }, contract: { status: 'SIGNED' }, vehicle: { status: 'MAINTENANCE' },
        });
        prisma.handover.findUnique.mockResolvedValue(null);
        await expect(service.create({ bookingId: 'b1' } as any)).rejects.toBeInstanceOf(BadRequestException);
    });
});

describe('DashboardService booking figures (item 9)', () => {
    it('excludes cancelled, splits ongoing / upcoming', async () => {
        const prisma = createPrismaMock();
        const counts: Record<string, number> = { all: 31, COMPLETED: 10, PENDING: 0, ONGOING: 1, CONFIRMED: 2, CONTRACTED: 3, CANCELLED: 15 };
        prisma.$runCommandRaw.mockImplementation(async (cmd: any) => ({
            n: cmd.count === 'Booking' ? (cmd.query ? counts[cmd.query.status] : counts.all) : 0,
        }));
        prisma.payment.aggregateRaw.mockResolvedValue([]);
        prisma.booking.aggregateRaw.mockResolvedValue([]);
        prisma.vehicle.groupBy.mockResolvedValue([]);
        prisma.employee.groupBy.mockResolvedValue([]);
        prisma.branch.findMany.mockResolvedValue([]);
        prisma.vehicleDocument.findMany.mockResolvedValue([]);
        const service = new DashboardService(prisma, { get: async () => null, set: async () => undefined } as any);
        const s: any = await service.stats();
        expect(s.totalBookings).toBe(16);
        expect(s.ongoingBookings).toBe(1);
        expect(s.upcomingBookings).toBe(5);
        expect(s.cancelledBookings).toBe(15);
        const pipeline = prisma.booking.aggregateRaw.mock.calls[0][0].pipeline;
        expect(pipeline[0].$match.status).toEqual({ $ne: 'CANCELLED' });
    });
});

describe('Reviews need a booking (item 15)', () => {
    const access: any = { assertOwnsBooking: jest.fn(async () => undefined) };
    const service: any = { create: jest.fn(async () => ({})) };
    const controller = new ReviewController(service, access);

    it('employee cannot post', async () => {
        await expect(controller.create({ bookingId: 'b1', rating: 1 } as any, { id: 'u', email: '', role: 'EMPLOYEE' })).rejects.toBeInstanceOf(ForbiddenException);
    });
    it('bookingId is required for everyone, admin included', async () => {
        await expect(controller.create({ rating: 1, customerId: 'c', vehicleId: 'v' } as any, { id: 'u', email: '', role: 'ADMIN' })).rejects.toBeInstanceOf(BadRequestException);
    });
    it('customer must own the booking', async () => {
        await controller.create({ bookingId: 'b1', rating: 5 } as any, { id: 'u', email: '', role: 'USER' });
        expect(access.assertOwnsBooking).toHaveBeenCalledWith(expect.objectContaining({ id: 'u' }), 'b1');
    });
    it('service takes customer and vehicle from the COMPLETED booking', async () => {
        const prisma = createPrismaMock();
        prisma.booking.findUnique.mockResolvedValue({ id: 'b1', status: 'COMPLETED', customerId: 'c1', vehicleId: 'v1' });
        prisma.review.findUnique.mockResolvedValue(null);
        prisma.customer.findUnique.mockResolvedValue({ id: 'c1' });
        prisma.vehicle.findUnique.mockResolvedValue({ id: 'v1' });
        prisma.review.aggregate.mockResolvedValue({ _avg: { rating: 4 }, _count: 1 });
        await new ReviewService(prisma, auditMock()).create({ bookingId: 'b1', rating: 4, customerId: 'other', vehicleId: 'other' } as any);
        expect(prisma.review.create.mock.calls[0][0].data).toMatchObject({ customerId: 'c1', vehicleId: 'v1' });
    });
});

describe('Blog and pages hide drafts (item 13)', () => {
    it('public post list is PUBLISHED only, author trimmed', async () => {
        const prisma = createPrismaMock();
        await new BlogService(prisma, auditMock()).listPosts({ status: 'DRAFT', limit: 100000 } as any);
        const args = prisma.blogPost.findMany.mock.calls[0][0];
        expect(args.where.status).toBe('PUBLISHED');
        expect(args.take).toBe(100);
        expect(args.include.author).toEqual({ select: { id: true, fullName: true, avatarUrl: true, bio: true } });
    });
    it('admin list can see drafts', async () => {
        const prisma = createPrismaMock();
        await new BlogService(prisma, auditMock()).listPosts({ status: 'DRAFT' } as any, { includeDrafts: true });
        expect(prisma.blogPost.findMany.mock.calls[0][0].where.status).toBe('DRAFT');
    });
    it('public post / page detail of a draft is 404', async () => {
        const prisma = createPrismaMock();
        prisma.blogPost.findUnique.mockResolvedValue({ id: 'p', status: 'DRAFT' });
        prisma.page.findUnique.mockResolvedValue({ id: 'g', status: 'DRAFT' });
        await expect(new BlogService(prisma, auditMock()).getPost('p')).rejects.toBeInstanceOf(NotFoundException);
        await expect(new PageService(prisma, auditMock()).findOne('g')).rejects.toBeInstanceOf(NotFoundException);
        await expect(new PageService(prisma, auditMock()).findOne('g', { includeDrafts: true })).resolves.toBeDefined();
    });
    it('public page list is PUBLISHED only', async () => {
        const prisma = createPrismaMock();
        await new PageService(prisma, auditMock()).findAll({ status: 'DRAFT' } as any);
        expect(prisma.page.findMany.mock.calls[0][0].where.status).toBe('PUBLISHED');
    });
});

describe('Vehicle documents are branch-scoped (item 11)', () => {
    it('checks the vehicle branch on create/update/delete and scopes the list', async () => {
        const access: any = { assertVehicleInStaffBranch: jest.fn(async () => undefined), staffBranchId: jest.fn(async () => 'BR1') };
        const service: any = {
            findOne: jest.fn(async () => ({ id: 'd1', vehicleId: 'vX' })),
            create: jest.fn(), update: jest.fn(), delete: jest.fn(), findAll: jest.fn(),
        };
        const c = new VehicleDocumentController(service, access);
        const user = { id: 'e', email: '', role: 'EMPLOYEE' };
        await c.create({ vehicleId: 'vA', docType: 'X' } as any, user);
        await c.update('d1', {} as any, user);
        await c.delete('d1', user);
        expect(access.assertVehicleInStaffBranch.mock.calls.map((x: any[]) => x[1])).toEqual(['vA', 'vX', 'vX']);
        await c.list({} as any, user);
        expect(service.findAll).toHaveBeenCalledWith({}, 'BR1');
    });
    it('update can clear expiresAt', async () => {
        const prisma = createPrismaMock();
        prisma.vehicleDocument.findUnique.mockResolvedValue({ id: 'd1', vehicleId: 'v' });
        await new VehicleDocumentService(prisma, auditMock(), redisMock()).update('d1', { expiresAt: null } as any);
        expect(prisma.vehicleDocument.update.mock.calls[0][0].data.expiresAt).toBeNull();
    });
});

describe('Deletes with history return 409 / soft delete (item 16)', () => {
    it('branch with vehicles → 409; with history only → deactivated', async () => {
        const prisma = createPrismaMock();
        prisma.branch.findUnique.mockResolvedValue({ id: 'b', name: 'B', isActive: true });
        prisma.vehicle.count.mockResolvedValue(2);
        const s = new BranchService(prisma, auditMock());
        await expect(s.delete('b')).rejects.toBeInstanceOf(ConflictException);
        prisma.vehicle.count.mockResolvedValue(0);
        prisma.booking.count.mockImplementation(async ({ where }: any) => (where.status ? 0 : 4));
        const res: any = await s.delete('b');
        expect(res.deactivated).toBe(true);
        expect(prisma.branch.delete).not.toHaveBeenCalled();
    });
    it('customer with bookings → 409', async () => {
        const prisma = createPrismaMock();
        prisma.customer.findUnique.mockResolvedValue({ id: 'c' });
        prisma.booking.count.mockResolvedValue(1);
        await expect(new CustomerService(prisma, auditMock()).delete('c')).rejects.toBeInstanceOf(ConflictException);
        expect(prisma.customer.delete).not.toHaveBeenCalled();
    });
    it('category with vehicles → 409', async () => {
        const prisma = createPrismaMock();
        prisma.vehicleCategory.findUnique.mockResolvedValue({ id: 'k' });
        prisma.vehicle.count.mockResolvedValue(3);
        await expect(new VehicleCategoryService(prisma, auditMock()).delete('k')).rejects.toBeInstanceOf(ConflictException);
    });
});
