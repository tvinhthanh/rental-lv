import { BadRequestException, ConflictException, Injectable, NotFoundException, Inject, forwardRef, Optional } from '@nestjs/common';
import { ContractService } from '../contact/contract.service';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';
import { BookingQueryDto } from './dto/booking-query.dto';
import { randomBytes } from 'crypto';
import { checkVehicleDocumentsComplete } from '@/common/utils/vehicle-document-checker';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { RedisService } from '@/shared/redis/redis.service';
import { NotificationGateway } from '../notification/notification.gateway';
import { memberDiscountPercent } from '../membership/membership.plans';
import { PriceQuote, priceRental, RateCard } from './booking-pricing';
import { QuoteBookingDto } from './dto/quote-booking.dto';
import { OPEN_MAINTENANCE_STATUSES } from '../vehicle/vehicle-status';

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaService;
type MemberLike = { membershipTier: string; membershipExpiresAt: Date | null } | null | undefined;
type PromoLike = { id: string; discountPercent: number | null; discountAmount: number | null; usedCount: number };

/** Times one customer may use the same promotion (bookings not cancelled). A per-promotion limit needs a schema field. */
export const PROMOTION_USES_PER_CUSTOMER = 1;

const CONTRACT_SUMMARY = {
    id: true, contractNo: true, status: true, startDate: true, endDate: true,
    totalAmount: true, depositAmount: true, signedAt: true, signedBy: true, createdAt: true,
} satisfies Prisma.ContractSelect;
const DAY_MS = 24 * 60 * 60 * 1000;
/**
 * Vehicle states that cannot be rented out. A blacklist rather than "AVAILABLE only": RENTED is a
 * status staff set by hand while a car is out, and the car stays bookable for dates no booking covers
 * (overlap is checked against bookings). UNAVAILABLE is shown to customers as "Hết xe"/"Không khả dụng".
 */
const UNRENTABLE_VEHICLE_STATUSES = ['UNAVAILABLE', 'MAINTENANCE', 'INACTIVE', 'RETIRED', 'SOLD'];
/** A pickup this far in the past is still accepted (clock skew, form filled in slowly). */
const PICKUP_PAST_SLACK_MS = 15 * 60 * 1000;
/** Vietnam has one time zone and no daylight saving: UTC+7 all year. */
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
/** PENDING bookings with no deposit are cancelled after this long (Bull job and the sweep). */
export const PENDING_HOLD_MS = 30 * 60 * 1000;
const OBJECT_ID = /^[0-9a-f]{24}$/i;

/** Calendar day (YYYY-MM-DD) of an instant in Asia/Ho_Chi_Minh. */
function vnDay(d: Date) {
    return new Date(d.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
}

@Injectable()
export class BookingService {

    constructor(
        private prisma: PrismaService,
        private audit: AuditLogService,
        private redisService: RedisService,
        @InjectQueue('booking-queue') private bookingQueue: Queue,
        private contracts: ContractService,
        @Optional() @Inject(forwardRef(() => NotificationGateway))
        private notificationGateway?: NotificationGateway
    ) { }

    //  GENERATE BOOKING CODE 
    generateBookingCode() {
        return 'BKG-' + randomBytes(4).toString('hex').toUpperCase();
    }

    /** Bookings in these states hold the car. CONTRACTED was missing, so a signed booking could be double-booked. */
    static readonly ACTIVE_STATUSES = ['PENDING', 'CONFIRMED', 'CONTRACTED', 'ONGOING'];

    /**
     * Status changes staff may make by hand. The others belong to a step that also writes its
     * paperwork, and setting them by hand left bookings stuck for good:
     *   CONTRACTED ← creating the contract, ONGOING ← the handover,
     *   COMPLETED  ← paid invoice + return report, CANCELLED ← cancel().
     */
    private static readonly MANUAL_TRANSITIONS: Record<string, string[]> = {
        PENDING: ['CONFIRMED'],
    };

    //  CHECK VEHICLE AVAILABLE 
    /**
     * Free if the vehicle is rentable and no active booking overlaps. Ranges are half-open,
     * so a booking returning at 10:00 does not block one picking up at 10:00.
     */
    async checkVehicleAvailable(vehicleId: string, pickup: Date, rt: Date, excludeBookingId?: string, db: Tx | PrismaService = this.prisma) {
        const vehicle = await db.vehicle.findUnique({ where: { id: vehicleId }, select: { status: true } });
        if (!vehicle) throw new NotFoundException('Vehicle not found');
        if (UNRENTABLE_VEHICLE_STATUSES.includes(vehicle.status)) return false;

        // An open maintenance ticket keeps the car in the workshop from its date until it is closed
        // (no end date), so any rental still running on or after that date collides with it.
        const workshop = await db.maintenance.findFirst({
            where: { vehicleId, status: { in: OPEN_MAINTENANCE_STATUSES }, maintenanceDate: { lt: rt } },
            select: { id: true },
        });
        if (workshop) return false;

        const overlapping = await db.booking.findFirst({
            where: {
                vehicleId,
                ...(excludeBookingId && { id: { not: excludeBookingId } }),
                status: { in: BookingService.ACTIVE_STATUSES },
                pickupDate: { lt: rt },
                returnDate: { gt: pickup },
            },
            select: { id: true },
        });
        return !overlapping;
    }

    /**
     * Pickup branch is where the car is: it must match the vehicle's branch (taken from the vehicle when
     * not given). A booking filed under another branch went to staff who do not have the car.
     * A return branch, when given, must exist.
     */
    private async resolveBranches(
        vehicleId: string,
        branchId: string | undefined,
        returnBranchId: string | undefined,
        db: Tx | PrismaService = this.prisma,
    ) {
        if (!OBJECT_ID.test(vehicleId)) throw new BadRequestException('Mã xe không hợp lệ');
        const vehicle = await db.vehicle.findUnique({
            where: { id: vehicleId },
            select: { branchId: true, branch: { select: { isActive: true } } },
        });
        if (!vehicle) throw new NotFoundException('Vehicle not found');
        if (branchId && branchId !== vehicle.branchId) {
            throw new BadRequestException('Chi nhánh nhận xe phải là chi nhánh đang giữ xe');
        }
        // A closed branch has no staff to hand the car over or take it back.
        if (vehicle.branch?.isActive === false) {
            throw new BadRequestException('Chi nhánh đang giữ xe đã ngừng hoạt động, không nhận đặt xe');
        }
        if (returnBranchId) {
            const ret = OBJECT_ID.test(returnBranchId)
                ? await db.branch.findUnique({ where: { id: returnBranchId }, select: { id: true, isActive: true } })
                : null;
            if (!ret) throw new BadRequestException('Chi nhánh trả xe không tồn tại');
            if (ret.isActive === false) throw new BadRequestException('Chi nhánh trả xe đã ngừng hoạt động');
        }
        return vehicle.branchId;
    }

    private assertPickupNotPast(pickup: Date) {
        if (pickup.getTime() < Date.now() - PICKUP_PAST_SLACK_MS) {
            throw new BadRequestException('Ngày nhận xe không được ở trong quá khứ');
        }
    }

    //  AUTO CALCULATE PRICE
    /**
     * Price of a rental, day by day (see booking-pricing.ts): weekend/holiday/hourly rates of the
     * price list and the pricing rules that apply to the vehicle. The vehicle's own override rate wins
     * over its price list when enabled (then the price list's special rates do not apply, the rules do).
     * A deactivated price list no longer prices anything.
     */
    async quotePrice(vehicleId: string, pickup: Date, rt: Date, db: Db = this.prisma): Promise<PriceQuote> {
        const vehicle = await db.vehicle.findUnique({ where: { id: vehicleId }, include: { priceList: true } });
        if (!vehicle) throw new NotFoundException('Vehicle not found');

        const override = vehicle.overridePriceEnabled && (vehicle.overrideDailyRate ?? 0) > 0;
        let card: RateCard;
        if (override) {
            card = { dailyRate: vehicle.overrideDailyRate! };
        } else {
            const pl = vehicle.priceList;
            if (!pl) throw new BadRequestException('Vehicle has no price list');
            if (pl.isActive === false) throw new BadRequestException('Bảng giá của xe đã ngừng áp dụng, chưa thể đặt xe này');
            if (!(pl.dailyRate > 0)) throw new BadRequestException('Bảng giá của xe không hợp lệ (giá ngày phải lớn hơn 0)');
            card = pl;
        }

        // Few rules exist; scope and dates are matched in priceRental (Mongo null vs unset makes a where clumsy).
        const rules = (await db.pricingRule.findMany({ where: { type: { in: ['weekend', 'holiday', 'seasonal'] } } })) ?? [];
        return priceRental(card, rules, pickup, rt, { id: vehicle.id ?? vehicleId, categoryId: vehicle.categoryId }, !override);
    }

    async calcPrice(vehicleId: string, pickup: Date, rt: Date, db: Db = this.prisma) {
        return (await this.quotePrice(vehicleId, pickup, rt, db)).baseAmount;
    }

    /** Discount from a promotion, capped at the base amount. */
    private promoDiscount(promo: { discountPercent: number | null; discountAmount: number | null }, base: number) {
        const d = promo.discountPercent ? (base * promo.discountPercent) / 100 : promo.discountAmount || 0;
        return Math.max(0, Math.round(Math.min(d, base)));
    }

    private memberDiscount(customer: MemberLike, base: number) {
        return Math.round((base * memberDiscountPercent(customer)) / 100);
    }

    /**
     * The one discount rule for create, update and quote:
     *  - a staff-entered amount wins (the promotion, if any, is kept on the booking);
     *  - otherwise the better of the paid-plan discount and the promotion (no stacking),
     *    and the promotion is only used when it is the better one.
     * `heldPromotion` is a promotion the booking already holds: it is not validated again
     * (its use is already counted; it may have expired since it was applied).
     */
    private async chooseDiscount(
        db: Db,
        args: {
            baseAmount: number;
            customer: MemberLike;
            customerId?: string;
            promotionId?: string | null;
            heldPromotion?: boolean;
            manualDiscount?: number;
            excludeBookingId?: string;
        },
    ) {
        const { baseAmount } = args;
        const memberDiscount = this.memberDiscount(args.customer, baseAmount);
        let promo: PromoLike | null = null;
        if (args.promotionId) {
            promo = args.heldPromotion
                ? await db.promotion.findUnique({ where: { id: args.promotionId } })
                : await this.validatePromotion(args.promotionId, db, args.customerId, args.excludeBookingId);
        }
        const promotionDiscount = promo ? this.promoDiscount(promo, baseAmount) : 0;

        let discount: number;
        let usePromotion: boolean;
        if (args.manualDiscount !== undefined) {
            discount = args.manualDiscount;
            usePromotion = !!promo;
        } else {
            usePromotion = !!promo && promotionDiscount > memberDiscount;
            discount = usePromotion ? promotionDiscount : memberDiscount;
        }
        discount = Math.max(0, Math.min(Math.round(discount), baseAmount));
        return { discount, usePromotion, memberDiscount, promotionDiscount, promo };
    }

    /**
     * Takes one use of a promotion inside the transaction. The update only matches while
     * usedCount is still what we read, so two bookings cannot both take the last use.
     */
    private async consumePromotion(tx: Tx, promotionId: string, customerId?: string, excludeBookingId?: string) {
        const promo = await this.validatePromotion(promotionId, tx, customerId, excludeBookingId);
        const { count } = await tx.promotion.updateMany({
            where: { id: promotionId, usedCount: promo.usedCount },
            data: { usedCount: { increment: 1 } },
        });
        if (count !== 1) throw new ConflictException('Promotion was just used by another booking, please retry');
        return promo;
    }

    private async releasePromotion(tx: Tx | PrismaService, promotionId?: string | null) {
        if (!promotionId) return;
        await tx.promotion.updateMany({ where: { id: promotionId, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } });
    }

    /**
     * Writing the vehicle document makes concurrent booking transactions for the same car
     * conflict in MongoDB, so only one of them can commit. This works even when Redis is down.
     */
    private claimVehicle(tx: Tx, vehicleId: string) {
        return tx.vehicle.update({ where: { id: vehicleId }, data: { updatedAt: new Date() }, select: { id: true } });
    }

    private async validatePromotion(promotionId: string, db: Db = this.prisma, customerId?: string, excludeBookingId?: string) {
        if (!OBJECT_ID.test(promotionId)) throw new BadRequestException('Promotion not found');
        const promo = await db.promotion.findUnique({ where: { id: promotionId } });
        if (!promo) throw new BadRequestException('Promotion not found');
        if (promo.status !== 'ACTIVE') throw new BadRequestException('Promotion is not active');

        const now = new Date();
        if (promo.startDate) {
            const start = new Date(promo.startDate);
            start.setHours(0, 0, 0, 0);
            if (start > now) {
                throw new BadRequestException('Promotion not started');
            }
        }
        if (promo.endDate) {
            const end = new Date(promo.endDate);
            end.setHours(23, 59, 59, 999);
            if (end < now) {
                throw new BadRequestException('Promotion expired');
            }
        }
        if (promo.usageLimit && promo.usedCount >= promo.usageLimit) {
            throw new BadRequestException('Promotion usage limit reached');
        }
        // One customer cannot reuse a code: count their bookings (not cancelled) that hold it.
        if (customerId) {
            const used = await db.booking.count({
                where: {
                    customerId,
                    promotionId,
                    status: { not: 'CANCELLED' },
                    ...(excludeBookingId && { id: { not: excludeBookingId } }),
                },
            });
            if (used >= PROMOTION_USES_PER_CUSTOMER) {
                throw new BadRequestException('Khách hàng đã dùng mã khuyến mãi này');
            }
        }
        return promo;
    }

    //  CHECK VEHICLE DOCUMENTS
    /** Required documents must stay valid until the car comes back, not just today. */
    private async checkVehicleDocuments(vehicleId: string, validUntil?: Date) {
        const { isValid, missingDocs } = await checkVehicleDocumentsComplete(this.prisma, vehicleId, validUntil);

        if (!isValid) {
            const docNames: Record<string, string> = {
                'REGISTRATION': 'Đăng kiểm',
                'INSURANCE': 'Bảo hiểm'
            };

            const missingNames = missingDocs.map(doc => {
                const [baseType, ...detail] = doc.split(' ');
                return [docNames[baseType] || baseType, ...detail].join(' ');
            }).join(', ');

            throw new BadRequestException(
                `Xe chưa đủ giấy tờ để cho thuê. Thiếu: ${missingNames}. Vui lòng cập nhật giấy tờ xe trước khi cho phép thuê.`
            );
        }

        return true;
    }

    // ============= LIST =============
    /**
     * Prisma counts with a $group over every matching document, even with no filter
     * (~0.5 s at 1M bookings). Unfiltered, ask MongoDB's count command, which reads collection metadata.
     */
    private async countBookings(where: Prisma.BookingWhereInput) {
        if (Object.keys(where).length) return this.prisma.booking.count({ where });
        const res = (await this.prisma.$runCommandRaw({ count: 'Booking' })) as { n?: number };
        return Number(res.n ?? 0);
    }

    async findAll(query: BookingQueryDto) {
        const page = Number(query.page) || 1;
        const limit = Math.min(Number(query.limit) || 20, 100);
        const skip = (page - 1) * limit;

        const where: Prisma.BookingWhereInput = {};

        if (query.search) {
            // Prefix search as a range. Prisma turns contains/startsWith into $regexMatch inside
            // $expr, which never uses an index (~4 s at 1M bookings). Codes are stored upper-case.
            const prefix = query.search.trim().toUpperCase();
            where.bookingCode = { gte: prefix, lt: prefix + '\uffff' };
        }

        if (query.status) where.status = query.status;
        if (query.branchId) where.branchId = query.branchId;
        if (query.customerId) where.customerId = query.customerId;
        if (query.vehicleId) where.vehicleId = query.vehicleId;

        const [items, total] = await Promise.all([
            this.prisma.booking.findMany({
                where,
                skip,
                take: limit,
                orderBy: { createdAt: 'desc' },
                include: {
                    customer: true,
                    vehicle: true,
                    branch: true,
                    returnBranch: true,
                    // Signature images stay out of booking payloads (also served to customers).
                    contract: { select: CONTRACT_SUMMARY },
                    deposit: true,
                    handover: true,
                    returnReport: true,
                    invoice: true,
                    review: true,
                    promotion: true
                }
            }),
            this.countBookings(where),
        ]);

        return {
            items,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit)
        };
    }

    //  DETAIL 
    async findOne(id: string) {
        const b = await this.prisma.booking.findUnique({
            where: { id },
            include: {
                customer: true,
                vehicle: true,
                branch: true,
                returnBranch: true,
                // Signature images stay out of booking payloads (also served to customers).
                contract: { select: CONTRACT_SUMMARY },
                deposit: true,
                handover: true,
                returnReport: true,
                invoice: true,
                review: true,
                promotion: true
            }
        });

        if (!b) throw new NotFoundException('Booking not found');
        return b;
    }

    //  CREATE BOOKING 
    async create(dto: CreateBookingDto, actorId?: string) {
        const lockToken = await this.redisService.acquireLock(`vehicle:${dto.vehicleId}`, 10000);
        if (!lockToken) {
            throw new BadRequestException('Hệ thống đang xử lý giao dịch cho xe này, vui lòng thử lại sau.');
        }
        try {
            const pickup = new Date(dto.pickupDate);
            const rt = new Date(dto.returnDate);

            if (pickup >= rt) throw new BadRequestException('Invalid pickup/return date');
            this.assertPickupNotPast(pickup);
            const branchId = await this.resolveBranches(dto.vehicleId, dto.branchId, dto.returnBranchId);

            if (!dto.customerId) throw new BadRequestException('customerId is required');
            // Kiểm tra thông tin khách hàng - bắt buộc có số bằng lái
            const customer = await this.prisma.customer.findUnique({
                where: { id: dto.customerId },
                select: { id: true, fullName: true, driverLicenseNo: true, driverLicenseExpiry: true, membershipTier: true, membershipExpiresAt: true }
            });
            if (!customer) throw new BadRequestException('Customer not found');
            if (!customer.driverLicenseNo) {
                throw new BadRequestException('Customer must provide driver license number before booking');
            }
            if (customer.driverLicenseExpiry) {
                const expiry = new Date(customer.driverLicenseExpiry);
                const now = new Date();
                if (expiry < now) {
                    throw new BadRequestException('Driver license is expired');
                }
            }

            // Giấy tờ xe phải đủ và còn hạn đến ngày trả xe mới cho thuê
            await this.checkVehicleDocuments(dto.vehicleId, rt);

            const booking = await this.prisma.$transaction(async (tx) => {
                await this.claimVehicle(tx, dto.vehicleId);
                if (!(await this.checkVehicleAvailable(dto.vehicleId, pickup, rt, undefined, tx))) {
                    throw new BadRequestException('Vehicle not available for selected dates');
                }

                const baseAmount = await this.calcPrice(dto.vehicleId, pickup, rt, tx);
                // dto.discountAmount is only kept for staff (the controller strips it for customers).
                // Otherwise the better of the paid-plan discount and the promotion applies (no stacking);
                // the promotion is only consumed when it is the one used.
                const choice = await this.chooseDiscount(tx, {
                    baseAmount, customer, customerId: customer.id,
                    promotionId: dto.promotionId || null, manualDiscount: dto.discountAmount,
                });
                const discount = choice.discount;
                let promotionId: string | undefined;
                if (choice.usePromotion && dto.promotionId) {
                    await this.consumePromotion(tx, dto.promotionId, customer.id);
                    promotionId = dto.promotionId;
                }

                return tx.booking.create({
                    data: {
                        bookingCode: this.generateBookingCode(),
                        customerId: customer.id,
                        vehicleId: dto.vehicleId,
                        branchId,
                        returnBranchId: dto.returnBranchId || undefined,
                        pickupDate: pickup,
                        returnDate: rt,
                        baseAmount,
                        discountAmount: discount,
                        totalAmount: baseAmount - discount,
                        promotionId,
                        note: dto.note,
                        status: 'PENDING'
                    }
                });
            });

            await this.audit.log(actorId ?? null, 'CREATE', 'Booking', booking.id, booking);

            // Queue booking for auto-cancel if not paid/confirmed within 30 minutes (async, non-blocking)
            this.bookingQueue.add(
                'auto-cancel',
                { bookingId: booking.id },
                { delay: PENDING_HOLD_MS } // 30 minutes; PendingBookingSweeper covers it when Redis is down
            ).catch(err => {
                console.error('Failed to add booking auto-cancel job:', err);
            });

            // Send notification to customer and employees (async, non-blocking)
            this.sendBookingNotification(customer.id, branchId, booking.bookingCode, booking.id).catch(err => {
                console.error('Failed to send booking notification:', err);
            });

            return booking;
        } finally {
            await this.redisService.releaseLock(`vehicle:${dto.vehicleId}`, lockToken);
        }
    }

    //  QUOTE
    /**
     * What create() would charge, without booking: same price formula and discount rule, so the
     * customer sees the server's number. A promotion that cannot be used is reported in
     * `promotionError` and the quote is given without it. Availability is not checked here.
     */
    async quote(dto: QuoteBookingDto, customerId?: string) {
        const pickup = new Date(dto.pickupDate);
        const rt = new Date(dto.returnDate);
        if (!(pickup < rt)) throw new BadRequestException('Invalid pickup/return date');
        if (!OBJECT_ID.test(dto.vehicleId)) throw new BadRequestException('Mã xe không hợp lệ');

        const price = await this.quotePrice(dto.vehicleId, pickup, rt);
        const customer = customerId && OBJECT_ID.test(customerId)
            ? await this.prisma.customer.findUnique({
                where: { id: customerId },
                select: { id: true, membershipTier: true, membershipExpiresAt: true },
            })
            : null;

        let promotionError: string | undefined;
        let choice;
        try {
            choice = await this.chooseDiscount(this.prisma, {
                baseAmount: price.baseAmount, customer, customerId: customer?.id, promotionId: dto.promotionId || null,
            });
        } catch (err) {
            if (!(err instanceof BadRequestException)) throw err;
            promotionError = err.message;
            choice = await this.chooseDiscount(this.prisma, { baseAmount: price.baseAmount, customer });
        }

        const appliedDiscount = choice.discount === 0 ? null : choice.usePromotion ? 'PROMOTION' : 'MEMBERSHIP';
        return {
            vehicleId: dto.vehicleId,
            pickupDate: pickup,
            returnDate: rt,
            days: price.days,
            lines: price.lines,
            baseAmount: price.baseAmount,
            memberDiscountPercent: memberDiscountPercent(customer),
            memberDiscount: choice.memberDiscount,
            promotionId: choice.promo ? dto.promotionId : null,
            promotionDiscount: choice.promotionDiscount,
            promotionApplied: choice.usePromotion,
            promotionError,
            appliedDiscount,
            discountAmount: choice.discount,
            totalAmount: price.baseAmount - choice.discount,
        };
    }

    private async sendBookingNotification(
        customerId: string,
        branchId: string,
        bookingCode: string,
        _bookingId: string
    ) {
        try {
            if (!this.notificationGateway) return;

            // 1. Send notification to customer
            const customer = await this.prisma.customer.findUnique({
                where: { id: customerId },
                select: { userId: true, fullName: true }
            });

            const customerMsg = `Bạn đã đặt xe thành công với mã booking: ${bookingCode}`;
            const staffMsg = `Có đơn đặt xe mới từ ${customer?.fullName || 'Khách hàng'} - Mã booking: ${bookingCode}`;

            const employees = await this.prisma.employee.findMany({
                where: { branchId, userId: { not: null } },
                select: { userId: true }
            });

            const rows: Prisma.NotificationCreateManyInput[] = [];
            if (customer?.userId) {
                this.notificationGateway.emitToUser(customer.userId, 'booking:created', { bookingCode, message: customerMsg });
                rows.push({ userId: customer.userId, title: 'Đặt xe thành công', message: customerMsg, status: 'UNREAD' });
            }
            for (const { userId } of employees) {
                if (!userId) continue;
                this.notificationGateway.emitToUser(userId, 'booking:created', { bookingCode, message: staffMsg });
                rows.push({ userId, title: 'Đơn đặt xe mới', message: staffMsg, status: 'UNREAD' });
            }
            // One insert instead of one round-trip per employee.
            if (rows.length) await this.prisma.notification.createMany({ data: rows });
        } catch (err) {
            // Ignore - notification is optional
            console.error('Error sending booking notifications:', err);
        }
    }

    //  UPDATE BOOKING (staff)
    /**
     * Only booking details are editable here; status goes through changeStatus/cancel.
     * Price is recalculated whenever dates, vehicle, discount or promotion change.
     */
    async update(id: string, dto: UpdateBookingDto, actorId?: string) {
        const before = await this.prisma.booking.findUnique({ where: { id } });
        if (!before) throw new NotFoundException('Booking not found');
        if (!['PENDING', 'CONFIRMED', 'CONTRACTED'].includes(before.status)) {
            throw new BadRequestException(`Cannot edit a booking that is ${before.status}`);
        }

        const pickup = dto.pickupDate ? new Date(dto.pickupDate) : before.pickupDate;
        const rt = dto.returnDate ? new Date(dto.returnDate) : before.returnDate;
        if (pickup >= rt) throw new BadRequestException('Invalid pickup/return date');
        // Only a pickup being moved must be in the future; an untouched past pickup (ongoing booking) is fine.
        if (dto.pickupDate && pickup.getTime() !== before.pickupDate.getTime()) this.assertPickupNotPast(pickup);
        const vehicleId = dto.vehicleId ?? before.vehicleId;

        // Pickup branch follows the car. Re-checked when the car or a branch changes.
        let branchId: string | undefined;
        if (dto.vehicleId || dto.branchId || dto.returnBranchId) {
            const vehicleBranch = await this.resolveBranches(vehicleId, dto.branchId, dto.returnBranchId || undefined);
            if (vehicleBranch !== before.branchId) branchId = vehicleBranch;
        }

        // A signed contract is what the customer agreed to: its dates, car and price cannot move under it.
        const changesTerms = !!(dto.pickupDate || dto.returnDate || dto.vehicleId || dto.discountAmount !== undefined || dto.promotionId !== undefined);
        if (changesTerms) {
            const contract = await this.prisma.contract.findUnique({ where: { bookingId: id }, select: { status: true } });
            if (contract && contract.status !== 'DRAFT') {
                throw new BadRequestException('Hợp đồng đã ký: không đổi được ngày, xe hay giá. Hủy đơn và đặt lại nếu cần thay đổi');
            }
        }

        const scheduleChanged = !!(dto.pickupDate || dto.returnDate || dto.vehicleId);
        // Documents must cover the new return date (and belong to the new car).
        if (scheduleChanged) await this.checkVehicleDocuments(vehicleId, rt);

        let staleContract: string | null = null;
        const updated = await this.prisma.$transaction(async (tx) => {
            if (scheduleChanged) {
                await this.claimVehicle(tx, vehicleId);
                if (!(await this.checkVehicleAvailable(vehicleId, pickup, rt, id, tx))) {
                    throw new BadRequestException('Vehicle not available for updated dates');
                }
            }

            const promotionChanged = dto.promotionId !== undefined && (dto.promotionId || null) !== (before.promotionId || null);
            const repriced = scheduleChanged || promotionChanged || dto.discountAmount !== undefined;

            let baseAmount = before.baseAmount;
            let discount = before.discountAmount;
            let promotionId: string | null | undefined;
            if (repriced) {
                baseAmount = scheduleChanged ? await this.calcPrice(vehicleId, pickup, rt, tx) : before.baseAmount;
                // Same rule as create, on the new base amount: a fixed amount is kept only when staff send
                // discountAmount now; otherwise the better of the paid-plan % and the promotion is recomputed.
                const customer = await tx.customer.findUnique({
                    where: { id: before.customerId },
                    select: { membershipTier: true, membershipExpiresAt: true }
                });
                const candidate = promotionChanged ? dto.promotionId || null : before.promotionId;
                const choice = await this.chooseDiscount(tx, {
                    baseAmount, customer, customerId: before.customerId,
                    promotionId: candidate, heldPromotion: !promotionChanged && !!before.promotionId,
                    manualDiscount: dto.discountAmount, excludeBookingId: id,
                });
                discount = choice.discount;
                const finalPromotionId = choice.usePromotion ? candidate : null;
                if ((finalPromotionId || null) !== (before.promotionId || null)) {
                    // The old promotion's use is given back; a new one is only taken when it is the one used.
                    await this.releasePromotion(tx, before.promotionId);
                    if (finalPromotionId) await this.consumePromotion(tx, finalPromotionId, before.customerId, id);
                    promotionId = finalPromotionId;
                }
            }

            const row = await tx.booking.update({
                where: { id },
                data: {
                    vehicleId,
                    branchId,
                    returnBranchId: dto.returnBranchId || undefined,
                    pickupDate: pickup,
                    returnDate: rt,
                    note: dto.note,
                    promotionId,
                    baseAmount,
                    discountAmount: discount,
                    totalAmount: baseAmount - discount,
                }
            });
            // An unsigned contract follows the booking (dates, amount); its PDF is rebuilt below.
            staleContract = await ContractService.syncWithBooking(tx, id, 'UPDATED');
            return row;
        });

        await this.audit.log(actorId ?? null, 'UPDATE', 'Booking', id, { before, after: updated });
        if (staleContract) this.contracts.refreshPdfLater(staleContract);
        return updated;
    }

    //  CHANGE STATUS (staff)
    async changeStatus(id: string, status: string, actorId?: string) {
        if (status === 'CANCELLED') return this.cancel(id, 'Cancelled by staff', actorId, true);

        const current = await this.prisma.booking.findUnique({ where: { id }, select: { status: true } });
        if (!current) throw new NotFoundException('Booking not found');
        if (!BookingService.MANUAL_TRANSITIONS[current.status]?.includes(status)) {
            throw new BadRequestException(
                `Cannot change booking from ${current.status} to ${status} by hand: ` +
                'CONTRACTED comes from creating the contract, ONGOING from the handover, COMPLETED from the paid invoice after return',
            );
        }

        // Conditional update: fails if someone else changed the status in between.
        const { count } = await this.prisma.booking.updateMany({ where: { id, status: current.status }, data: { status } });
        if (count !== 1) throw new ConflictException('Booking status changed concurrently, please retry');

        await this.audit.log(actorId ?? null, 'STATUS', 'Booking', id, { from: current.status, to: status });
        return this.prisma.booking.findUnique({ where: { id } });
    }

    //  CANCEL
    /**
     * Customers may cancel before the contract is signed; staff until the car is handed over
     * (also an ONGOING booking with no handover, which older manual status changes left stuck).
     * Frees the promotion use, flags a held deposit for refund and voids an invoice nothing was paid on.
     */
    async cancel(id: string, reason: string | undefined, actorId?: string, byStaff = false) {
        const current = await this.prisma.booking.findUnique({
            where: { id },
            select: { status: true, promotionId: true, handover: { select: { id: true } } },
        });
        if (!current) throw new NotFoundException('Booking not found');
        const cancellable = byStaff ? ['PENDING', 'CONFIRMED', 'CONTRACTED'] : ['PENDING', 'CONFIRMED'];
        const stuckOngoing = byStaff && current.status === 'ONGOING' && !current.handover;
        if (!cancellable.includes(current.status) && !stuckOngoing) {
            throw new BadRequestException(`Cannot cancel a booking that is ${current.status}`);
        }

        const followUp = await this.prisma.$transaction(async (tx) => {
            const { count } = await tx.booking.updateMany({
                where: { id, status: current.status },
                data: { status: 'CANCELLED', cancelReason: reason },
            });
            if (count !== 1) throw new ConflictException('Booking status changed concurrently, please retry');
            await this.releasePromotion(tx, current.promotionId);
            const money = await this.settleCancelledBookingMoney(tx, id);
            const contractId = await ContractService.syncWithBooking(tx, id, 'CANCELLED');
            return { ...money, contractId };
        });

        await this.audit.log(actorId ?? null, 'CANCEL', 'Booking', id, { reason, ...followUp });
        // Reprint the contract with the "ĐÃ HỦY" watermark.
        if (followUp.contractId) this.contracts.refreshPdfLater(followUp.contractId);
        return this.prisma.booking.findUnique({ where: { id } });
    }

    /**
     * Cancels a booking whose hold ran out: still PENDING and no deposit taken. Used by the Bull
     * job and by PendingBookingSweeper, so both free the promotion, settle the invoice and cancel
     * the contract like cancel() does. Safe to run twice or concurrently: the update only matches a
     * PENDING booking, and the deposit check is inside the same transaction.
     * Returns true when this call cancelled it.
     */
    async autoCancelUnpaid(bookingId: string, source: string) {
        const reason = 'Tự động hủy do quá thời gian giữ xe/chưa đặt cọc.';
        const followUp = await this.prisma.$transaction(async (tx) => {
            const booking = await tx.booking.findUnique({
                where: { id: bookingId },
                select: { status: true, promotionId: true, deposit: { select: { id: true } } },
            });
            // Once a deposit is taken the customer has paid; cancelling would strand their money.
            if (!booking || booking.status !== 'PENDING' || booking.deposit) return null;

            const { count } = await tx.booking.updateMany({
                where: { id: bookingId, status: 'PENDING' },
                data: { status: 'CANCELLED', cancelReason: reason },
            });
            if (count !== 1) return null;
            await this.releasePromotion(tx, booking.promotionId);
            const money = await this.settleCancelledBookingMoney(tx, bookingId);
            const contractId = await ContractService.syncWithBooking(tx, bookingId, 'CANCELLED');
            return { ...money, contractId };
        });
        if (!followUp) return false;

        await this.audit.log(null, 'CANCEL', 'Booking', bookingId, { reason: `Tự động hủy (${source})`, before: 'PENDING', ...followUp });
        if (followUp.contractId) this.contracts.refreshPdfLater(followUp.contractId);
        return true;
    }

    /** PENDING bookings older than the hold time with no deposit (for the sweep). */
    async findExpiredPendingIds(limit = 200) {
        const rows = await this.prisma.booking.findMany({
            where: { status: 'PENDING', createdAt: { lt: new Date(Date.now() - PENDING_HOLD_MS) }, deposit: { is: null } },
            select: { id: true },
            orderBy: { createdAt: 'asc' },
            take: limit,
        });
        return rows.map((r) => r.id);
    }

    /**
     * Money left on a cancelled booking. A deposit with a balance becomes PENDING_REFUND so staff
     * see it must be paid back (it used to stay HELD with nothing pointing at it). An invoice with
     * no successful payment is voided; one with payments is left as is for a refund.
     * Shared with the auto-cancel job.
     */
    async settleCancelledBookingMoney(tx: Tx, bookingId: string) {
        const result: { depositToRefund?: number; invoiceCancelled?: boolean } = {};
        let deposit = await tx.deposit.findUnique({ where: { bookingId } });

        const invoice = await tx.invoice.findUnique({ where: { bookingId } });
        if (invoice && invoice.status !== 'CANCELLED') {
            const paid = await tx.payment.count({ where: { invoiceId: invoice.id, status: 'SUCCESS' } });
            if (!paid) {
                // Deposit money applied to this invoice goes back to the deposit balance first.
                if (deposit && invoice.depositApplied > 0) {
                    deposit = await tx.deposit.update({
                        where: { id: deposit.id },
                        data: { usedAmount: Math.max(deposit.usedAmount - invoice.depositApplied, 0) },
                    });
                    await tx.depositDetail.create({
                        data: {
                            depositId: deposit.id,
                            itemType: 'INVOICE',
                            identifier: invoice.invoiceNo,
                            amount: invoice.depositApplied,
                            notes: `Released from cancelled invoice ${invoice.invoiceNo}`,
                        },
                    });
                }
                await tx.invoice.update({ where: { id: invoice.id }, data: { status: 'CANCELLED', depositApplied: 0 } });
                result.invoiceCancelled = true;
            }
        }

        if (deposit) {
            const remaining = deposit.totalAmount - deposit.usedAmount - deposit.refundedAmount;
            if (remaining > 0 && deposit.status === 'HELD') {
                await tx.deposit.update({ where: { id: deposit.id }, data: { status: 'PENDING_REFUND' } });
                result.depositToRefund = remaining;
            }
        }
        return result;
    }

    //  DELETE (admin)
    /** Only bookings that never got paperwork can be removed; anything else must be cancelled to keep the history. */
    async delete(id: string, actorId?: string) {
        const b = await this.prisma.booking.findUnique({
            where: { id },
            include: { contract: true, deposit: true, invoice: true, handover: true },
        });
        if (!b) throw new NotFoundException('Booking not found');
        if (b.contract || b.deposit || b.invoice || b.handover) {
            throw new BadRequestException('Booking has contract/deposit/invoice; cancel it instead of deleting');
        }
        if (BookingService.ACTIVE_STATUSES.includes(b.status)) await this.releasePromotion(this.prisma, b.promotionId);
        await this.audit.log(actorId ?? null, 'DELETE', 'Booking', id);
        return this.prisma.booking.delete({ where: { id } });
    }

    /**
     * Days a car is taken, as calendar days in Asia/Ho_Chi_Minh (they were UTC days, so a pickup
     * before 07:00 showed as busy from the day before). Ranges are half-open like the overlap check:
     * the return day is not listed, since a new pickup at or after the return time is accepted.
     * `start`/`end` stay day strings for the date picker; `startAt`/`endAt` give the exact times.
     */
    async getDateAvailable(vehicleId: string) {
        const bookings = await this.prisma.booking.findMany({
            where: {
                vehicleId,
                status: { in: BookingService.ACTIVE_STATUSES },
                returnDate: { gt: new Date() },
            },
            select: { pickupDate: true, returnDate: true },
            orderBy: { pickupDate: 'asc' },
        });

        // Merge overlapping or touching bookings into one block.
        const merged: { start: Date; end: Date }[] = [];
        for (const b of bookings) {
            const last = merged[merged.length - 1];
            if (last && b.pickupDate <= last.end) {
                if (b.returnDate > last.end) last.end = b.returnDate;
            } else {
                merged.push({ start: b.pickupDate, end: b.returnDate });
            }
        }

        const dates = new Set<string>();
        for (const range of merged) {
            const endDay = vnDay(range.end);
            let day = vnDay(range.start);
            // The pickup day is always busy; then every day before the return day.
            do {
                dates.add(day);
                day = new Date(Date.parse(day) + DAY_MS).toISOString().slice(0, 10);
            } while (day < endDay);
        }

        return {
            vehicleId,
            unavailableRanges: merged.map((m) => ({
                start: vnDay(m.start),
                end: vnDay(m.end),
                startAt: m.start.toISOString(),
                endAt: m.end.toISOString(),
            })),
            dates: [...dates],
        };
    }

    /**
     * Bookings picked up or returned at a branch, newest first, paged.
     * Unpaged, a busy branch returned tens of thousands of rows with nine relations each
     * and never finished on a 1M-booking dataset.
     */
    async getByBranch(branchId: string, query: { status?: string; page?: string; limit?: string } = {}) {
        const page = Math.max(Number(query.page) || 1, 1);
        const limit = Math.min(Math.max(Number(query.limit) || 200, 1), 500);
        const statuses = query.status?.split(',').map((x) => x.trim()).filter(Boolean);
        const where: Prisma.BookingWhereInput = {
            OR: [{ branchId }, { returnBranchId: branchId }],
            ...(statuses?.length && { status: { in: statuses } }),
        };
        const [items, total] = await this.prisma.$transaction([
            this.prisma.booking.findMany({
                where,
                include: {
                    customer: true,
                    vehicle: { include: { category: true, branch: true } },
                    branch: true,
                    returnBranch: true,
                    // Signature images stay out of booking payloads (also served to customers).
                    contract: { select: CONTRACT_SUMMARY },
                    deposit: true,
                    handover: true,
                    returnReport: true,
                    invoice: true
                },
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit,
            }),
            this.prisma.booking.count({ where }),
        ]);
        return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
    }
}
