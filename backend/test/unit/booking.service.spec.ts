import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { BookingService } from '@/modules/booking/booking.service';
import { auditMock, createPrismaMock, freezeTime, oid, PrismaMock } from '../helpers/prisma-mock';

jest.mock('@/modules/contact/contract-pdf', () => ({ DEFAULT_CONTRACT_TERMS: 'TERMS', renderContractPdf: jest.fn() }));

const NOW = '2026-12-16T03:00:00.000Z'; // 10:00 in Vietnam
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const VEHICLE = oid(1);
const BRANCH_A = oid(0xa);
const BRANCH_B = oid(0xb);
const at = (offsetMs: number) => new Date(Date.parse(NOW) + offsetMs);

type Row = { id: string; vehicleId: string; status: string; pickupDate: Date; returnDate: Date };

/** Evaluates the overlap query of checkVehicleAvailable against in-memory rows, like MongoDB would. */
function overlapFinder(rows: Row[]) {
    return async ({ where }: any) =>
        rows.find(
            (r) =>
                r.vehicleId === where.vehicleId &&
                (!where.id?.not || r.id !== where.id.not) &&
                where.status.in.includes(r.status) &&
                r.pickupDate < where.pickupDate.lt &&
                r.returnDate > where.returnDate.gt,
        ) ?? null;
}

describe('BookingService', () => {
    let prisma: PrismaMock;
    let audit: any;
    let redis: any;
    let queue: any;
    let contracts: any;
    let service: BookingService;
    let vehicle: any;

    beforeEach(() => {
        freezeTime(NOW);
        prisma = createPrismaMock();
        audit = auditMock();
        redis = { acquireLock: jest.fn(async () => 'lock'), releaseLock: jest.fn(async () => undefined) };
        queue = { add: jest.fn(async () => ({})) };
        contracts = { refreshPdfLater: jest.fn() };
        service = new BookingService(prisma, audit, redis, queue, contracts);

        vehicle = {
            id: VEHICLE, status: 'AVAILABLE', branchId: BRANCH_A,
            overridePriceEnabled: false, overrideDailyRate: null, priceList: { dailyRate: 500_000 },
        };
        prisma.vehicle.findUnique.mockImplementation(async () => vehicle);
        prisma.customer.findUnique.mockResolvedValue({ id: 'c1', fullName: 'A', driverLicenseNo: 'DL1', driverLicenseExpiry: null });
        prisma.vehicleDocument.findMany.mockResolvedValue([{ docType: 'REGISTRATION' }, { docType: 'INSURANCE' }]);
        prisma.booking.findFirst.mockResolvedValue(null);
        prisma.booking.create.mockImplementation(async ({ data }: any) => ({ id: 'b-new', ...data }));
    });

    afterEach(() => jest.useRealTimers());

    const dto = (over: Record<string, any> = {}) => ({
        customerId: 'c1', vehicleId: VEHICLE, branchId: '',
        pickupDate: at(DAY).toISOString(), returnDate: at(3 * DAY).toISOString(), ...over,
    });

    // ------------------------------------------------------------------ status
    describe('changeStatus (manual transitions)', () => {
        it('allows PENDING → CONFIRMED with a conditional update', async () => {
            prisma.booking.findUnique.mockResolvedValueOnce({ status: 'PENDING' }).mockResolvedValueOnce({ id: 'b1', status: 'CONFIRMED' });
            const res = await service.changeStatus('b1', 'CONFIRMED', 'u1');
            expect(prisma.booking.updateMany).toHaveBeenCalledWith({ where: { id: 'b1', status: 'PENDING' }, data: { status: 'CONFIRMED' } });
            expect(res).toEqual({ id: 'b1', status: 'CONFIRMED' });
            expect(audit.log).toHaveBeenCalledWith('u1', 'STATUS', 'Booking', 'b1', { from: 'PENDING', to: 'CONFIRMED' });
        });

        it.each([
            ['PENDING', 'CONTRACTED'], ['PENDING', 'ONGOING'], ['PENDING', 'COMPLETED'],
            ['CONFIRMED', 'CONTRACTED'], ['CONFIRMED', 'ONGOING'], ['CONTRACTED', 'ONGOING'],
            ['ONGOING', 'COMPLETED'], ['CONFIRMED', 'PENDING'], ['CONFIRMED', 'CONFIRMED'],
        ])('rejects %s → %s by hand', async (from, to) => {
            prisma.booking.findUnique.mockResolvedValue({ status: from });
            await expect(service.changeStatus('b1', to)).rejects.toBeInstanceOf(BadRequestException);
            expect(prisma.booking.updateMany).not.toHaveBeenCalled();
        });

        it('reports a concurrent change as a conflict', async () => {
            prisma.booking.findUnique.mockResolvedValue({ status: 'PENDING' });
            prisma.booking.updateMany.mockResolvedValue({ count: 0 });
            await expect(service.changeStatus('b1', 'CONFIRMED')).rejects.toBeInstanceOf(ConflictException);
        });

        it('404 for an unknown booking', async () => {
            prisma.booking.findUnique.mockResolvedValue(null);
            await expect(service.changeStatus('x', 'CONFIRMED')).rejects.toBeInstanceOf(NotFoundException);
        });

        it('CANCELLED goes through cancel() as staff (CONTRACTED is cancellable by staff)', async () => {
            prisma.booking.findUnique.mockResolvedValue({ status: 'CONTRACTED', promotionId: null, handover: null });
            await service.changeStatus('b1', 'CANCELLED', 'u1');
            expect(prisma.booking.updateMany).toHaveBeenCalledWith({
                where: { id: 'b1', status: 'CONTRACTED' },
                data: { status: 'CANCELLED', cancelReason: 'Cancelled by staff' },
            });
        });
    });

    // ------------------------------------------------------------------ availability / price
    describe('checkVehicleAvailable', () => {
        const existing: Row = { id: 'b0', vehicleId: VEHICLE, status: 'CONFIRMED', pickupDate: at(DAY), returnDate: at(DAY + 2 * HOUR) };

        beforeEach(() => prisma.booking.findFirst.mockImplementation(overlapFinder([existing])));

        it('half-open ranges: a pickup exactly at the other booking\'s return time is free', async () => {
            await expect(service.checkVehicleAvailable(VEHICLE, at(DAY + 2 * HOUR), at(DAY + 5 * HOUR))).resolves.toBe(true);
        });

        it('a return exactly at the other booking\'s pickup time is free', async () => {
            await expect(service.checkVehicleAvailable(VEHICLE, at(DAY - 3 * HOUR), at(DAY))).resolves.toBe(true);
        });

        it('one minute of overlap blocks', async () => {
            await expect(service.checkVehicleAvailable(VEHICLE, at(DAY + 2 * HOUR - 60_000), at(DAY + 5 * HOUR))).resolves.toBe(false);
        });

        it('excludes the booking being edited', async () => {
            await expect(service.checkVehicleAvailable(VEHICLE, at(DAY), at(DAY + HOUR), 'b0')).resolves.toBe(true);
        });

        it('CONTRACTED bookings hold the car, CANCELLED/COMPLETED do not', async () => {
            expect(BookingService.ACTIVE_STATUSES).toEqual(expect.arrayContaining(['PENDING', 'CONFIRMED', 'CONTRACTED', 'ONGOING']));
            expect(BookingService.ACTIVE_STATUSES).not.toContain('CANCELLED');
            expect(BookingService.ACTIVE_STATUSES).not.toContain('COMPLETED');
            existing.status = 'CANCELLED';
            await expect(service.checkVehicleAvailable(VEHICLE, at(DAY), at(DAY + HOUR))).resolves.toBe(true);
            existing.status = 'CONFIRMED';
        });

        it.each(['UNAVAILABLE', 'MAINTENANCE', 'INACTIVE', 'RETIRED', 'SOLD'])('vehicle %s is never available', async (status) => {
            vehicle.status = status;
            await expect(service.checkVehicleAvailable(VEHICLE, at(10 * DAY), at(11 * DAY))).resolves.toBe(false);
        });

        it('RENTED vehicle stays bookable for free dates', async () => {
            vehicle.status = 'RENTED';
            await expect(service.checkVehicleAvailable(VEHICLE, at(10 * DAY), at(11 * DAY))).resolves.toBe(true);
        });
    });

    describe('checkVehicleAvailable: open maintenance tickets', () => {
        type Ticket = { vehicleId: string; status: string; maintenanceDate: Date };
        const finder = (tickets: Ticket[]) => async ({ where }: any) =>
            tickets.find((t) => t.vehicleId === where.vehicleId && where.status.in.includes(t.status) && t.maintenanceDate < where.maintenanceDate.lt) ?? null;

        it('refuses a rental running on or after an open ticket\'s date; one ending before it is fine', async () => {
            prisma.maintenance.findFirst.mockImplementation(finder([{ vehicleId: VEHICLE, status: 'PENDING', maintenanceDate: at(5 * DAY) }]));
            await expect(service.checkVehicleAvailable(VEHICLE, at(4 * DAY), at(6 * DAY))).resolves.toBe(false);
            await expect(service.checkVehicleAvailable(VEHICLE, at(10 * DAY), at(11 * DAY))).resolves.toBe(false);
            await expect(service.checkVehicleAvailable(VEHICLE, at(DAY), at(5 * DAY))).resolves.toBe(true);
        });

        it('IN_PROGRESS blocks; DONE / CANCELLED tickets do not', async () => {
            prisma.maintenance.findFirst.mockImplementation(finder([{ vehicleId: VEHICLE, status: 'DONE', maintenanceDate: at(DAY) }, { vehicleId: VEHICLE, status: 'CANCELLED', maintenanceDate: at(DAY) }]));
            await expect(service.checkVehicleAvailable(VEHICLE, at(2 * DAY), at(3 * DAY))).resolves.toBe(true);
            prisma.maintenance.findFirst.mockImplementation(finder([{ vehicleId: VEHICLE, status: 'IN_PROGRESS', maintenanceDate: at(-DAY) }]));
            await expect(service.checkVehicleAvailable(VEHICLE, at(2 * DAY), at(3 * DAY))).resolves.toBe(false);
        });

        it('create and date edits are refused when a ticket falls in the rental', async () => {
            prisma.maintenance.findFirst.mockImplementation(finder([{ vehicleId: VEHICLE, status: 'PENDING', maintenanceDate: at(2 * DAY) }]));
            await expect(service.create(dto() as any)).rejects.toThrow('Vehicle not available');
            prisma.booking.findUnique.mockResolvedValue({
                id: 'b1', status: 'CONFIRMED', customerId: 'c1', vehicleId: VEHICLE, branchId: BRANCH_A, promotionId: null,
                pickupDate: at(DAY), returnDate: at(DAY + 12 * HOUR), baseAmount: 500_000, discountAmount: 0,
            });
            await expect(service.update('b1', { returnDate: at(3 * DAY).toISOString() } as any)).rejects.toThrow('not available for updated dates');
        });
    });

    describe('calcPrice', () => {
        it.each([
            [2 * HOUR, 1],
            [DAY, 1],
            [DAY + 1, 2],
            [25 * HOUR, 2],
            [3 * DAY, 3],
        ])('%i ms → %i day(s) × daily rate', async (ms, days) => {
            await expect(service.calcPrice(VEHICLE, at(0), at(ms))).resolves.toBe(days * 500_000);
        });

        it('uses the override rate when enabled', async () => {
            vehicle.overridePriceEnabled = true;
            vehicle.overrideDailyRate = 700_000;
            await expect(service.calcPrice(VEHICLE, at(0), at(2 * DAY))).resolves.toBe(1_400_000);
        });

        it('ignores the override rate when disabled, or enabled without a rate', async () => {
            vehicle.overrideDailyRate = 700_000;
            await expect(service.calcPrice(VEHICLE, at(0), at(DAY))).resolves.toBe(500_000);
            vehicle.overridePriceEnabled = true;
            vehicle.overrideDailyRate = null;
            await expect(service.calcPrice(VEHICLE, at(0), at(DAY))).resolves.toBe(500_000);
        });

        it('rounds to whole đồng', async () => {
            vehicle.priceList.dailyRate = 333_333.4;
            await expect(service.calcPrice(VEHICLE, at(0), at(3 * DAY))).resolves.toBe(1_000_000);
        });

        it('rejects a vehicle without any rate', async () => {
            vehicle.priceList = null;
            await expect(service.calcPrice(VEHICLE, at(0), at(DAY))).rejects.toBeInstanceOf(BadRequestException);
        });
    });

    // ------------------------------------------------------------------ create
    describe('create', () => {
        it('creates a PENDING booking priced from the vehicle, branch taken from the vehicle', async () => {
            const b = await service.create(dto() as any, 'u1');
            expect(prisma.booking.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    vehicleId: VEHICLE, branchId: BRANCH_A, status: 'PENDING',
                    baseAmount: 1_000_000, discountAmount: 0, totalAmount: 1_000_000,
                }),
            });
            expect(b.id).toBe('b-new');
            expect(queue.add).toHaveBeenCalledWith('auto-cancel', { bookingId: 'b-new' }, { delay: 30 * 60 * 1000 });
            expect(redis.releaseLock).toHaveBeenCalled();
        });

        it('rejects an UNAVAILABLE vehicle', async () => {
            vehicle.status = 'UNAVAILABLE';
            await expect(service.create(dto() as any)).rejects.toThrow('Vehicle not available');
            expect(prisma.booking.create).not.toHaveBeenCalled();
            expect(redis.releaseLock).toHaveBeenCalled();
        });

        it('rejects a booking overlapping another one', async () => {
            prisma.booking.findFirst.mockResolvedValue({ id: 'other' });
            await expect(service.create(dto() as any)).rejects.toThrow('Vehicle not available');
        });

        it('accepts a pickup up to 15 minutes in the past', async () => {
            await expect(service.create(dto({ pickupDate: at(-14 * 60_000).toISOString() }) as any)).resolves.toBeDefined();
        });

        it('rejects a pickup more than 15 minutes in the past', async () => {
            await expect(service.create(dto({ pickupDate: at(-16 * 60_000).toISOString() }) as any)).rejects.toThrow('quá khứ');
        });

        it('rejects pickup ≥ return', async () => {
            await expect(service.create(dto({ returnDate: at(DAY).toISOString() }) as any)).rejects.toThrow('Invalid pickup/return date');
        });

        it('accepts the vehicle\'s own branch explicitly', async () => {
            await service.create(dto({ branchId: BRANCH_A }) as any);
            expect(prisma.booking.create.mock.calls[0][0].data.branchId).toBe(BRANCH_A);
        });

        it('rejects a pickup branch other than the vehicle\'s', async () => {
            await expect(service.create(dto({ branchId: BRANCH_B }) as any)).rejects.toThrow('Chi nhánh nhận xe');
        });

        it('rejects a malformed vehicle id', async () => {
            await expect(service.create(dto({ vehicleId: 'nope' }) as any)).rejects.toThrow('Mã xe không hợp lệ');
        });

        it('rejects an unknown return branch (malformed or missing)', async () => {
            await expect(service.create(dto({ returnBranchId: 'bad' }) as any)).rejects.toThrow('Chi nhánh trả xe không tồn tại');
            prisma.branch.findUnique.mockResolvedValue(null);
            await expect(service.create(dto({ returnBranchId: BRANCH_B }) as any)).rejects.toThrow('Chi nhánh trả xe không tồn tại');
        });

        it('keeps an existing return branch', async () => {
            prisma.branch.findUnique.mockResolvedValue({ id: BRANCH_B });
            await service.create(dto({ returnBranchId: BRANCH_B }) as any);
            expect(prisma.booking.create.mock.calls[0][0].data).toMatchObject({ branchId: BRANCH_A, returnBranchId: BRANCH_B });
        });

        it('rejects a customer without a driver licence', async () => {
            prisma.customer.findUnique.mockResolvedValue({ id: 'c1', driverLicenseNo: null });
            await expect(service.create(dto() as any)).rejects.toThrow('driver license');
        });

        it('rejects a vehicle missing required documents', async () => {
            prisma.vehicleDocument.findMany.mockResolvedValue([{ docType: 'REGISTRATION' }]);
            await expect(service.create(dto() as any)).rejects.toThrow('Bảo hiểm');
        });

        it('fails fast when the vehicle lock is busy', async () => {
            redis.acquireLock.mockResolvedValue(null);
            await expect(service.create(dto() as any)).rejects.toBeInstanceOf(BadRequestException);
            expect(prisma.$transaction).not.toHaveBeenCalled();
        });
    });

    // ------------------------------------------------------------------ update
    describe('update', () => {
        let before: any;
        beforeEach(() => {
            before = {
                id: 'b1', status: 'CONFIRMED', vehicleId: VEHICLE, branchId: BRANCH_A, promotionId: null,
                pickupDate: at(-2 * HOUR), returnDate: at(2 * DAY), baseAmount: 1_000_000, discountAmount: 0,
            };
            prisma.booking.findUnique.mockResolvedValue(before);
            prisma.booking.findUniqueOrThrow.mockImplementation(async () => before);
        });

        it('does not re-check an unchanged past pickup when only the return date moves', async () => {
            await expect(service.update('b1', { returnDate: at(3 * DAY).toISOString() } as any)).resolves.toBeDefined();
        });

        it('does not re-check when the same pickup is sent again', async () => {
            await expect(service.update('b1', { pickupDate: before.pickupDate.toISOString(), note: 'x' } as any)).resolves.toBeDefined();
        });

        it('rejects moving the pickup into the past', async () => {
            await expect(service.update('b1', { pickupDate: at(-HOUR).toISOString() } as any)).rejects.toThrow('quá khứ');
        });

        it.each(['COMPLETED', 'CANCELLED', 'ONGOING'])('cannot edit a %s booking', async (status) => {
            before.status = status;
            await expect(service.update('b1', { note: 'x' } as any)).rejects.toBeInstanceOf(BadRequestException);
        });

        it.each([
            ['returnDate', { returnDate: at(4 * DAY).toISOString() }],
            ['pickupDate', { pickupDate: at(DAY).toISOString() }],
            ['vehicleId', { vehicleId: oid(2) }],
            ['discountAmount', { discountAmount: 10_000 }],
            ['promotionId', { promotionId: 'p1' }],
        ])('signed contract blocks changing %s', async (_f, change) => {
            prisma.contract.findUnique.mockResolvedValue({ status: 'SIGNED' });
            await expect(service.update('b1', change as any)).rejects.toThrow('Hợp đồng đã ký');
            expect(prisma.booking.update).not.toHaveBeenCalled();
        });

        it('signed contract still allows a note', async () => {
            prisma.contract.findUnique.mockResolvedValue({ id: 'k1', status: 'SIGNED' });
            await expect(service.update('b1', { note: 'call first' } as any)).resolves.toBeDefined();
            expect(prisma.contract.update).not.toHaveBeenCalled();
        });

        it('a DRAFT contract follows the new dates and amount', async () => {
            const newReturn = at(3 * DAY);
            prisma.contract.findUnique.mockResolvedValue({ id: 'k1', status: 'DRAFT', depositAmount: 300_000 });
            prisma.booking.update.mockImplementation(async ({ data }: any) => Object.assign(before, data));
            await service.update('b1', { returnDate: newReturn.toISOString() } as any);
            expect(prisma.contract.update).toHaveBeenCalledWith({
                where: { id: 'k1' },
                data: expect.objectContaining({ endDate: newReturn, totalAmount: before.totalAmount }),
            });
            expect(contracts.refreshPdfLater).toHaveBeenCalledWith('k1');
        });

        it('booking follows the vehicle to its branch when the car changes', async () => {
            const other = oid(2);
            prisma.vehicle.findUnique.mockImplementation(async ({ where }: any) =>
                where.id === other ? { ...vehicle, id: other, branchId: BRANCH_B } : vehicle);
            await service.update('b1', { vehicleId: other } as any);
            expect(prisma.booking.update.mock.calls[0][0].data).toMatchObject({ vehicleId: other, branchId: BRANCH_B });
        });

        it('rejects a pickup branch that is not the vehicle\'s', async () => {
            await expect(service.update('b1', { branchId: BRANCH_B } as any)).rejects.toThrow('Chi nhánh nhận xe');
        });

        describe('removing or swapping a promotion', () => {
            beforeEach(() => {
                Object.assign(before, { customerId: 'c1', promotionId: 'p1', discountAmount: 500_000, totalAmount: 500_000 });
            });

            it('removing the promotion drops its discount', async () => {
                prisma.customer.findUnique.mockResolvedValue({ membershipTier: 'BASIC', membershipExpiresAt: null });
                await service.update('b1', { promotionId: '' } as any);
                expect(prisma.booking.update.mock.calls[0][0].data).toMatchObject({
                    promotionId: null, discountAmount: 0, totalAmount: 1_000_000,
                });
            });

            it('removing the promotion falls back to an active paid-plan discount', async () => {
                prisma.customer.findUnique.mockResolvedValue({ membershipTier: 'VIP', membershipExpiresAt: at(30 * DAY) });
                await service.update('b1', { promotionId: '' } as any);
                expect(prisma.booking.update.mock.calls[0][0].data).toMatchObject({ discountAmount: 200_000, totalAmount: 800_000 });
            });

            it('a new promotion worth less than the plan discount gives the plan discount and is not used', async () => {
                const P2 = oid(0x72);
                prisma.customer.findUnique.mockResolvedValue({ membershipTier: 'VIP', membershipExpiresAt: at(30 * DAY) });
                prisma.promotion.findUnique.mockResolvedValue({ id: P2, status: 'ACTIVE', discountPercent: 5, discountAmount: null, usageLimit: null, usedCount: 0 });
                await service.update('b1', { promotionId: P2 } as any);
                expect(prisma.booking.update.mock.calls[0][0].data).toMatchObject({ promotionId: null, discountAmount: 200_000 });
                // Old one given back, new one never taken.
                expect(prisma.promotion.updateMany).toHaveBeenCalledTimes(1);
                expect(prisma.promotion.updateMany.mock.calls[0][0].data).toEqual({ usedCount: { decrement: 1 } });
            });

            it('a new promotion worth more than the plan is used (old released, new consumed)', async () => {
                const P3 = oid(0x73);
                prisma.customer.findUnique.mockResolvedValue({ membershipTier: 'PREMIUM', membershipExpiresAt: at(30 * DAY) });
                prisma.promotion.findUnique.mockResolvedValue({ id: P3, status: 'ACTIVE', discountPercent: 30, discountAmount: null, usageLimit: null, usedCount: 4 });
                await service.update('b1', { promotionId: P3 } as any);
                expect(prisma.booking.update.mock.calls[0][0].data).toMatchObject({ promotionId: P3, discountAmount: 300_000, totalAmount: 700_000 });
                expect(prisma.promotion.updateMany).toHaveBeenCalledWith({ where: { id: P3, usedCount: 4 }, data: { usedCount: { increment: 1 } } });
            });

            it('a staff discount sent with the change still wins', async () => {
                await service.update('b1', { promotionId: '', discountAmount: 50_000 } as any);
                expect(prisma.booking.update.mock.calls[0][0].data).toMatchObject({ discountAmount: 50_000 });
            });
        });
    });

    // ------------------------------------------------------------------ pricing (rates + rules)
    // NOW is Wednesday 16/12/2026 10:00 in Vietnam: at(2 * DAY) is Friday, at(3 * DAY) Saturday.
    describe('calcPrice: weekend/holiday/hourly rates and pricing rules', () => {
        const rule = (over: Record<string, any>) => ({
            id: over.id ?? 'r', name: 'R', type: 'weekend', percent: null, amount: null,
            startDate: null, endDate: null, vehicleId: null, categoryId: null, ...over,
        });
        beforeEach(() => {
            vehicle.categoryId = 'cat1';
            vehicle.priceList = { dailyRate: 500_000, weekendRate: 600_000, holidayRate: 900_000, hourlyRate: null, isActive: true };
        });

        it('Friday → Monday: Friday at the daily rate, Saturday and Sunday at the weekend rate', async () => {
            await expect(service.calcPrice(VEHICLE, at(2 * DAY), at(5 * DAY))).resolves.toBe(500_000 + 2 * 600_000);
        });

        it('a day covered by any holiday rule uses the holiday rate (rule of another category: no surcharge)', async () => {
            prisma.pricingRule.findMany.mockResolvedValue([
                rule({ type: 'holiday', categoryId: 'other', percent: 50, startDate: new Date('2026-12-18'), endDate: new Date('2026-12-18') }),
            ]);
            await expect(service.calcPrice(VEHICLE, at(DAY), at(3 * DAY))).resolves.toBe(500_000 + 900_000);
        });

        it('applies one rule per day: holiday before weekend; vehicle rule before category rule', async () => {
            prisma.pricingRule.findMany.mockResolvedValue([
                rule({ id: 'wk-cat', type: 'weekend', categoryId: 'cat1', percent: 10 }),
                rule({ id: 'wk-veh', type: 'weekend', vehicleId: VEHICLE, amount: 50_000 }),
                rule({ id: 'hol', type: 'holiday', categoryId: 'cat1', percent: 20, startDate: new Date('2026-12-19'), endDate: new Date('2026-12-19') }),
            ]);
            const q = await service.quotePrice(VEHICLE, at(2 * DAY), at(5 * DAY));
            expect(q.lines.map((l) => [l.date, l.kind, l.ruleId, l.amount])).toEqual([
                ['2026-12-18', 'weekday', undefined, 500_000],
                ['2026-12-19', 'holiday', 'hol', 900_000 + 180_000],
                ['2026-12-20', 'weekend', 'wk-veh', 600_000 + 50_000],
            ]);
            expect(q.baseAmount).toBe(500_000 + 1_080_000 + 650_000);
        });

        it('ignores rules for another vehicle or category, and seasonal rules outside their dates', async () => {
            prisma.pricingRule.findMany.mockResolvedValue([
                rule({ type: 'weekend', categoryId: 'other', percent: 50 }),
                rule({ type: 'weekend', vehicleId: oid(99), percent: 50 }),
                rule({ type: 'seasonal', categoryId: 'cat1', percent: 50, startDate: new Date('2027-01-01') }),
            ]);
            await expect(service.calcPrice(VEHICLE, at(2 * DAY), at(4 * DAY))).resolves.toBe(500_000 + 600_000);
        });

        it('a short last slot is charged by the hour when cheaper than a day', async () => {
            vehicle.priceList.hourlyRate = 50_000;
            await expect(service.calcPrice(VEHICLE, at(0), at(DAY + 3 * HOUR))).resolves.toBe(500_000 + 150_000);
            await expect(service.calcPrice(VEHICLE, at(0), at(DAY + 20 * HOUR))).resolves.toBe(500_000 + 500_000);
        });

        it('override rate: same rate every day, price-list rates ignored, rules still apply', async () => {
            vehicle.overridePriceEnabled = true;
            vehicle.overrideDailyRate = 700_000;
            vehicle.priceList.isActive = false;
            prisma.pricingRule.findMany.mockResolvedValue([rule({ type: 'weekend', categoryId: 'cat1', percent: 10 })]);
            await expect(service.calcPrice(VEHICLE, at(2 * DAY), at(4 * DAY))).resolves.toBe(700_000 + 770_000);
        });

        it('rejects a deactivated price list and a non-positive daily rate', async () => {
            vehicle.priceList.isActive = false;
            await expect(service.calcPrice(VEHICLE, at(0), at(DAY))).rejects.toThrow('ngừng áp dụng');
            vehicle.priceList.isActive = true;
            vehicle.priceList.dailyRate = -500_000;
            await expect(service.calcPrice(VEHICLE, at(0), at(DAY))).rejects.toThrow('giá ngày');
        });
    });

    // ------------------------------------------------------------------ discounts on edit, per-customer limit
    describe('discount rule shared by create and update', () => {
        const PROMO = oid(0x70);
        const VIP = { id: 'c1', fullName: 'A', driverLicenseNo: 'DL1', driverLicenseExpiry: null, membershipTier: 'VIP', membershipExpiresAt: at(30 * DAY) };
        let before: any;
        beforeEach(() => {
            before = {
                id: 'b1', status: 'CONFIRMED', customerId: 'c1', vehicleId: VEHICLE, branchId: BRANCH_A, promotionId: null,
                pickupDate: at(DAY), returnDate: at(3 * DAY), baseAmount: 1_000_000, discountAmount: 200_000, totalAmount: 800_000,
            };
            prisma.booking.findUnique.mockResolvedValue(before);
            prisma.customer.findUnique.mockResolvedValue(VIP);
        });

        it('VIP booking extended: plan % recomputed on the new base (not the old amount)', async () => {
            await service.update('b1', { returnDate: at(8 * DAY).toISOString() } as any);
            expect(prisma.booking.update.mock.calls[0][0].data).toMatchObject({
                baseAmount: 3_500_000, discountAmount: 700_000, totalAmount: 2_800_000,
            });
        });

        it('adding a promotion worse than the plan keeps the plan discount', async () => {
            prisma.promotion.findUnique.mockResolvedValue({ id: PROMO, status: 'ACTIVE', discountPercent: 5, discountAmount: null, usageLimit: null, usedCount: 0 });
            await service.update('b1', { promotionId: PROMO } as any);
            expect(prisma.booking.update.mock.calls[0][0].data).toMatchObject({ discountAmount: 200_000, promotionId: undefined });
            expect(prisma.promotion.updateMany).not.toHaveBeenCalled();
        });

        it('held fixed-amount promotion that becomes worse than the plan after extending is given back', async () => {
            Object.assign(before, { promotionId: PROMO, discountAmount: 300_000, totalAmount: 700_000 });
            prisma.promotion.findUnique.mockResolvedValue({ id: PROMO, status: 'ACTIVE', discountPercent: null, discountAmount: 300_000, usedCount: 1 });
            await service.update('b1', { returnDate: at(8 * DAY).toISOString() } as any);
            expect(prisma.booking.update.mock.calls[0][0].data).toMatchObject({ promotionId: null, discountAmount: 700_000 });
            expect(prisma.promotion.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: PROMO }, data: { usedCount: { decrement: 1 } } });
        });

        it('held promotion still better after a date change stays, without being taken again', async () => {
            Object.assign(before, { promotionId: PROMO, discountAmount: 500_000, totalAmount: 500_000 });
            // Expired since it was applied: a held promotion is not validated again.
            prisma.promotion.findUnique.mockResolvedValue({ id: PROMO, status: 'INACTIVE', discountPercent: 50, discountAmount: null, usedCount: 1 });
            await service.update('b1', { returnDate: at(4 * DAY).toISOString() } as any);
            expect(prisma.booking.update.mock.calls[0][0].data).toMatchObject({ promotionId: undefined, baseAmount: 1_500_000, discountAmount: 750_000 });
            expect(prisma.promotion.updateMany).not.toHaveBeenCalled();
        });

        it('a note-only edit keeps the amounts', async () => {
            await service.update('b1', { note: 'x' } as any);
            expect(prisma.booking.update.mock.calls[0][0].data).toMatchObject({ baseAmount: 1_000_000, discountAmount: 200_000 });
        });

        it('one use per customer: a code already on another of their bookings is refused', async () => {
            prisma.promotion.findUnique.mockResolvedValue({ id: PROMO, status: 'ACTIVE', discountPercent: 50, discountAmount: null, usageLimit: null, usedCount: 3 });
            prisma.booking.count.mockResolvedValue(1);
            await expect(service.create(dto({ promotionId: PROMO }) as any)).rejects.toThrow('đã dùng mã');
            expect(prisma.booking.count).toHaveBeenCalledWith({ where: { customerId: 'c1', promotionId: PROMO, status: { not: 'CANCELLED' } } });
        });

        it('create: promotion better than the plan is consumed; the edit excludes its own booking from the count', async () => {
            prisma.promotion.findUnique.mockResolvedValue({ id: PROMO, status: 'ACTIVE', discountPercent: 50, discountAmount: null, usageLimit: null, usedCount: 3 });
            await service.create(dto({ promotionId: PROMO }) as any);
            expect(prisma.booking.create.mock.calls[0][0].data).toMatchObject({ promotionId: PROMO, discountAmount: 500_000 });
            await service.update('b1', { promotionId: PROMO } as any);
            expect(prisma.booking.count).toHaveBeenLastCalledWith({ where: { customerId: 'c1', promotionId: PROMO, status: { not: 'CANCELLED' }, id: { not: 'b1' } } });
        });
    });

    describe('quote', () => {
        const PROMO = oid(0x71);
        beforeEach(() => {
            prisma.customer.findUnique.mockResolvedValue({ id: oid(0xc1), membershipTier: 'VIP', membershipExpiresAt: at(30 * DAY) });
        });
        const q = (over: Record<string, any> = {}) => ({ vehicleId: VEHICLE, pickupDate: at(DAY).toISOString(), returnDate: at(3 * DAY).toISOString(), ...over });

        it('VIP with a 10% code: the plan discount applies, the code is not used', async () => {
            prisma.promotion.findUnique.mockResolvedValue({ id: PROMO, status: 'ACTIVE', discountPercent: 10, discountAmount: null, usedCount: 0 });
            const r = await service.quote(q({ promotionId: PROMO }) as any, oid(0xc1));
            expect(r).toMatchObject({ baseAmount: 1_000_000, memberDiscount: 200_000, promotionDiscount: 100_000, promotionApplied: false, appliedDiscount: 'MEMBERSHIP', totalAmount: 800_000 });
        });

        it('fixed-amount code worth more than the plan is applied', async () => {
            prisma.promotion.findUnique.mockResolvedValue({ id: PROMO, status: 'ACTIVE', discountPercent: null, discountAmount: 300_000, usedCount: 0 });
            const r = await service.quote(q({ promotionId: PROMO }) as any, oid(0xc1));
            expect(r).toMatchObject({ appliedDiscount: 'PROMOTION', discountAmount: 300_000, totalAmount: 700_000 });
        });

        it('an unusable code is reported and the quote is given without it', async () => {
            prisma.promotion.findUnique.mockResolvedValue({ id: PROMO, status: 'INACTIVE', discountPercent: 50, discountAmount: null, usedCount: 0 });
            const r = await service.quote(q({ promotionId: PROMO }) as any);
            expect(r).toMatchObject({ promotionError: 'Promotion is not active', discountAmount: 0, totalAmount: 1_000_000, appliedDiscount: null });
        });
    });

    // ------------------------------------------------------------------ branches & documents
    describe('inactive branches and document expiry', () => {
        it('rejects a booking for a car at an inactive branch, or returned to one', async () => {
            vehicle.branch = { isActive: false };
            await expect(service.create(dto() as any)).rejects.toThrow('ngừng hoạt động');
            vehicle.branch = { isActive: true };
            prisma.branch.findUnique.mockResolvedValue({ id: BRANCH_B, isActive: false });
            await expect(service.create(dto({ returnBranchId: BRANCH_B }) as any)).rejects.toThrow('Chi nhánh trả xe đã ngừng hoạt động');
        });

        it('rejects insurance that expires before the return date', async () => {
            prisma.vehicleDocument.findMany.mockResolvedValue([{ docType: 'REGISTRATION' }, { docType: 'INSURANCE', expiresAt: at(2 * DAY) }]);
            await expect(service.create(dto() as any)).rejects.toThrow('Bảo hiểm (hết hạn trước ngày trả xe)');
        });

        it('an expired old copy next to a renewed one is fine', async () => {
            prisma.vehicleDocument.findMany.mockResolvedValue([
                { docType: 'REGISTRATION' },
                { docType: 'INSURANCE', expiresAt: at(-30 * DAY) },
                { docType: 'INSURANCE', expiresAt: at(365 * DAY) },
            ]);
            await expect(service.create(dto() as any)).resolves.toBeDefined();
        });

        it('editing the dates re-checks documents against the new return date', async () => {
            prisma.booking.findUnique.mockResolvedValue({
                id: 'b1', status: 'CONFIRMED', customerId: 'c1', vehicleId: VEHICLE, branchId: BRANCH_A, promotionId: null,
                pickupDate: at(DAY), returnDate: at(3 * DAY), baseAmount: 1_000_000, discountAmount: 0,
            });
            prisma.vehicleDocument.findMany.mockResolvedValue([{ docType: 'REGISTRATION' }, { docType: 'INSURANCE', expiresAt: at(5 * DAY) }]);
            await expect(service.update('b1', { returnDate: at(10 * DAY).toISOString() } as any)).rejects.toThrow('hết hạn trước ngày trả xe');
            expect(prisma.booking.update).not.toHaveBeenCalled();
        });
    });

    // ------------------------------------------------------------------ cancel / money
    describe('cancel', () => {
        it('customers cannot cancel a CONTRACTED booking; staff can', async () => {
            prisma.booking.findUnique.mockResolvedValue({ status: 'CONTRACTED', promotionId: null, handover: null });
            await expect(service.cancel('b1', 'r')).rejects.toBeInstanceOf(BadRequestException);
            await expect(service.cancel('b1', 'r', 'u1', true)).resolves.toBeDefined();
        });

        it('staff can cancel a stuck ONGOING booking without handover, not one that was handed over', async () => {
            prisma.booking.findUnique.mockResolvedValue({ status: 'ONGOING', promotionId: null, handover: null });
            await expect(service.cancel('b1', 'r', 'u1', true)).resolves.toBeDefined();
            prisma.booking.findUnique.mockResolvedValue({ status: 'ONGOING', promotionId: null, handover: { id: 'h1' } });
            await expect(service.cancel('b1', 'r', 'u1', true)).rejects.toBeInstanceOf(BadRequestException);
        });

        it.each(['COMPLETED', 'CANCELLED'])('cannot cancel a %s booking', async (status) => {
            prisma.booking.findUnique.mockResolvedValue({ status, promotionId: null, handover: null });
            await expect(service.cancel('b1', 'r', 'u1', true)).rejects.toBeInstanceOf(BadRequestException);
        });

        it('releases the promotion, cancels the contract and reprints it', async () => {
            prisma.booking.findUnique.mockResolvedValue({ status: 'CONFIRMED', promotionId: 'p1', handover: null });
            prisma.contract.findUnique.mockResolvedValue({ id: 'k1', status: 'DRAFT' });
            await service.cancel('b1', 'r', 'u1');
            expect(prisma.promotion.updateMany).toHaveBeenCalledWith({
                where: { id: 'p1', usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } },
            });
            expect(prisma.contract.update).toHaveBeenCalledWith({ where: { id: 'k1' }, data: expect.objectContaining({ status: 'CANCELLED' }) });
            expect(contracts.refreshPdfLater).toHaveBeenCalledWith('k1');
        });

        it('conflict when the status changed meanwhile', async () => {
            prisma.booking.findUnique.mockResolvedValue({ status: 'PENDING', promotionId: null, handover: null });
            prisma.booking.updateMany.mockResolvedValue({ count: 0 });
            await expect(service.cancel('b1', 'r')).rejects.toBeInstanceOf(ConflictException);
        });
    });

    describe('settleCancelledBookingMoney', () => {
        let deposit: any;
        beforeEach(() => {
            deposit = { id: 'd1', totalAmount: 500_000, usedAmount: 200_000, refundedAmount: 0, status: 'HELD' };
            prisma.deposit.findUnique.mockResolvedValue(deposit);
            prisma.deposit.update.mockImplementation(async ({ data }: any) => ({ ...deposit, ...data }));
            prisma.invoice.findUnique.mockResolvedValue({ id: 'i1', invoiceNo: 'INV-1', status: 'UNPAID', depositApplied: 200_000 });
        });

        it('unpaid invoice: cancelled, applied deposit released, deposit PENDING_REFUND for the whole balance', async () => {
            const res = await service.settleCancelledBookingMoney(prisma, 'b1');
            expect(prisma.deposit.update).toHaveBeenNthCalledWith(1, { where: { id: 'd1' }, data: { usedAmount: 0 } });
            expect(prisma.depositDetail.create).toHaveBeenCalledWith({ data: expect.objectContaining({ depositId: 'd1', amount: 200_000 }) });
            expect(prisma.invoice.update).toHaveBeenCalledWith({ where: { id: 'i1' }, data: { status: 'CANCELLED', depositApplied: 0 } });
            expect(prisma.deposit.update).toHaveBeenNthCalledWith(2, { where: { id: 'd1' }, data: { status: 'PENDING_REFUND' } });
            expect(res).toEqual({ invoiceCancelled: true, depositToRefund: 500_000 });
        });

        it('invoice with a successful payment is left for a refund; only the free deposit balance is flagged', async () => {
            prisma.payment.count.mockResolvedValue(1);
            const res = await service.settleCancelledBookingMoney(prisma, 'b1');
            expect(prisma.invoice.update).not.toHaveBeenCalled();
            expect(res).toEqual({ depositToRefund: 300_000 });
        });

        it('already-cancelled invoice is not touched', async () => {
            prisma.invoice.findUnique.mockResolvedValue({ id: 'i1', status: 'CANCELLED', depositApplied: 0 });
            deposit.usedAmount = 0;
            const res = await service.settleCancelledBookingMoney(prisma, 'b1');
            expect(prisma.invoice.update).not.toHaveBeenCalled();
            expect(res).toEqual({ depositToRefund: 500_000 });
        });

        it('deposit with nothing left, or not HELD, keeps its status', async () => {
            prisma.invoice.findUnique.mockResolvedValue(null);
            deposit.usedAmount = 300_000;
            deposit.refundedAmount = 200_000;
            await expect(service.settleCancelledBookingMoney(prisma, 'b1')).resolves.toEqual({});
            deposit.usedAmount = 0;
            deposit.refundedAmount = 0;
            deposit.status = 'REFUNDED';
            await expect(service.settleCancelledBookingMoney(prisma, 'b1')).resolves.toEqual({});
            expect(prisma.deposit.update).not.toHaveBeenCalled();
        });

        it('no deposit, no invoice → nothing to do', async () => {
            prisma.deposit.findUnique.mockResolvedValue(null);
            prisma.invoice.findUnique.mockResolvedValue(null);
            await expect(service.settleCancelledBookingMoney(prisma, 'b1')).resolves.toEqual({});
        });
    });

    describe('autoCancelUnpaid', () => {
        it('skips a booking that has a deposit', async () => {
            prisma.booking.findUnique.mockResolvedValue({ status: 'PENDING', promotionId: null, deposit: { id: 'd1' } });
            await expect(service.autoCancelUnpaid('b1', 'test')).resolves.toBe(false);
            expect(prisma.booking.updateMany).not.toHaveBeenCalled();
        });

        it.each(['CONFIRMED', 'CONTRACTED', 'CANCELLED'])('skips a %s booking', async (status) => {
            prisma.booking.findUnique.mockResolvedValue({ status, promotionId: null, deposit: null });
            await expect(service.autoCancelUnpaid('b1', 'test')).resolves.toBe(false);
            expect(prisma.booking.updateMany).not.toHaveBeenCalled();
        });

        it('skips a missing booking', async () => {
            prisma.booking.findUnique.mockResolvedValue(null);
            await expect(service.autoCancelUnpaid('b1', 'test')).resolves.toBe(false);
        });

        it('cancels an unpaid PENDING booking conditionally and logs it', async () => {
            prisma.booking.findUnique.mockResolvedValue({ status: 'PENDING', promotionId: 'p1', deposit: null });
            await expect(service.autoCancelUnpaid('b1', 'sweep')).resolves.toBe(true);
            expect(prisma.booking.updateMany).toHaveBeenCalledWith({
                where: { id: 'b1', status: 'PENDING' }, data: expect.objectContaining({ status: 'CANCELLED' }),
            });
            expect(prisma.promotion.updateMany).toHaveBeenCalled();
            expect(audit.log).toHaveBeenCalledWith(null, 'CANCEL', 'Booking', 'b1', expect.objectContaining({ before: 'PENDING' }));
        });

        it('returns false when another run cancelled it first', async () => {
            prisma.booking.findUnique.mockResolvedValue({ status: 'PENDING', promotionId: null, deposit: null });
            prisma.booking.updateMany.mockResolvedValue({ count: 0 });
            await expect(service.autoCancelUnpaid('b1', 'sweep')).resolves.toBe(false);
            expect(audit.log).not.toHaveBeenCalled();
        });

        it('findExpiredPendingIds asks for PENDING older than 30 min without deposit', async () => {
            prisma.booking.findMany.mockResolvedValue([{ id: 'a' }, { id: 'b' }]);
            await expect(service.findExpiredPendingIds()).resolves.toEqual(['a', 'b']);
            const { where } = prisma.booking.findMany.mock.calls[0][0];
            expect(where).toMatchObject({ status: 'PENDING', deposit: { is: null } });
            expect(where.createdAt.lt).toEqual(at(-30 * 60_000));
        });
    });

    // ------------------------------------------------------------------ calendar
    describe('getDateAvailable (Vietnam calendar days)', () => {
        const run = async (rows: Array<[string, string]>) => {
            prisma.booking.findMany.mockResolvedValue(rows.map(([p, r]) => ({ pickupDate: new Date(p), returnDate: new Date(r) })));
            return service.getDateAvailable(VEHICLE);
        };

        it('lists pickup day up to the day before return; the return day stays free', async () => {
            const res = await run([['2026-12-20T01:00:00Z', '2026-12-22T03:00:00Z']]);
            expect(res.dates).toEqual(['2026-12-20', '2026-12-21']);
            expect(res.unavailableRanges).toEqual([{
                start: '2026-12-20', end: '2026-12-22', startAt: '2026-12-20T01:00:00.000Z', endAt: '2026-12-22T03:00:00.000Z',
            }]);
        });

        it('uses UTC+7: a 01:00 VN pickup is on that VN day, not the UTC day before', async () => {
            const res = await run([['2026-12-19T18:00:00Z', '2026-12-20T10:00:00Z']]);
            expect(res.dates).toEqual(['2026-12-20']);
        });

        it('a same-day rental still blocks that day', async () => {
            const res = await run([['2026-12-20T01:00:00Z', '2026-12-20T09:00:00Z']]);
            expect(res.dates).toEqual(['2026-12-20']);
        });

        it('merges touching bookings into one block', async () => {
            const res = await run([
                ['2026-12-20T01:00:00Z', '2026-12-22T03:00:00Z'],
                ['2026-12-22T03:00:00Z', '2026-12-23T03:00:00Z'],
            ]);
            expect(res.unavailableRanges).toHaveLength(1);
            expect(res.dates).toEqual(['2026-12-20', '2026-12-21', '2026-12-22']);
        });

        it('only asks for active bookings that have not ended', async () => {
            await run([]);
            const { where } = prisma.booking.findMany.mock.calls[0][0];
            expect(where.status.in).toEqual(BookingService.ACTIVE_STATUSES);
            expect(where.returnDate.gt).toEqual(new Date(NOW));
        });
    });
});
