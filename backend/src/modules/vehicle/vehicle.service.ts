import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { CreateVehicleDto } from './dto/create-vehicle.dto';
import { UpdateVehicleDto } from './dto/update-vehicle.dto';
import { VehicleQueryDto } from './dto/vehicle-query.dto';
import { checkVehicleDocumentsComplete, documentReadyVehicleIds } from '@/common/utils/vehicle-document-checker';
import { RedisService } from '@/shared/redis/redis.service';

import { NotificationGateway } from '../notification/notification.gateway';
import { VehicleViewCounterService } from './vehicle-view-counter.service';
import { ACTIVE_BOOKING_STATUSES, MANUAL_HOLD_STATUSES, MANUAL_VEHICLE_STATUSES, RETIRED_STATUSES, derivedVehicleStatus, isVehicleOut } from './vehicle-status';

/**
 * Documents as any visitor may see them (vehicle list/detail are public): type and validity only.
 * Numbers, scans (fileUrl) and internal notes stay behind the staff-only /vehicle-documents routes.
 */
const PUBLIC_DOCUMENT_SELECT = { id: true, docType: true, documentName: true, issuedAt: true, expiresAt: true } as const;

@Injectable()
export class VehicleService {
    constructor(
        private prisma: PrismaService,
        private audit: AuditLogService,
        private redisService: RedisService,
        private notificationGateway: NotificationGateway,
        private viewCounter: VehicleViewCounterService
    ) { }

    // ----------------------------------------------------------
    // LIST
    // ----------------------------------------------------------
    async clearVehicleCache() {
        try {
            const redis = this.redisService.getClient();
            if (redis && redis.status === 'ready') {
                const keys = await redis.keys('vehicles:*');
                if (keys.length > 0) {
                    await redis.del(...keys);
                }
            }
        } catch (err) {
            console.error('Failed to clear vehicles cache:', err);
        }
    }

    async findAll(query: VehicleQueryDto) {
        const cacheKey = `vehicles:list:${JSON.stringify(query)}`;
        
        try {
            const cached = await this.redisService.get(cacheKey);
            if (cached) {
                return JSON.parse(cached);
            }
        } catch (err) {
            console.error('Failed to get vehicles from cache:', err);
        }

        const page = Math.max(Number(query.page) || 1, 1);
        const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 1000);
        const skip = (page - 1) * limit;

        const where: any = {};

        if (query.search) {
            where.OR = [
                { name: { contains: query.search, mode: 'insensitive' } },
                { licensePlate: { contains: query.search, mode: 'insensitive' } },
                { model: { contains: query.search, mode: 'insensitive' } }
            ];
        }

        if (query.status) where.status = query.status;
        // Customer catalogue: cars taken out of service are not offered at all.
        else if (query.skipDocumentCheck !== 'true') where.status = { notIn: RETIRED_STATUSES };
        if (query.branchId) where.branchId = query.branchId;
        if (query.categoryId) where.categoryId = query.categoryId;
        if (query.priceListId) where.priceListId = query.priceListId;

        // Customers only see vehicles with valid registration and insurance (admin passes skipDocumentCheck=true).
        // Filter in the query, before paging: filtering each page afterwards returned short pages
        // and reported the page's count as the total.
        if (query.skipDocumentCheck !== 'true') {
            where.id = { in: await documentReadyVehicleIds(this.prisma) };
            // Cars of a branch that stopped operating cannot be booked (booking refuses them), so the
            // catalogue does not offer them either.
            const closed = await this.prisma.branch.findMany({ where: { isActive: false }, select: { id: true } });
            if (closed.length) where.AND = [...(where.AND ?? []), { branchId: { notIn: closed.map((b) => b.id) } }];
        }

        const [items, total] = await Promise.all([
            this.prisma.vehicle.findMany({
                where,
                skip,
                take: limit,
                orderBy: { createdAt: 'desc' },
                include: {
                    category: true,
                    branch: true,
                    priceList: true,
                    brand: true,
                    vehicleDocuments: { select: PUBLIC_DOCUMENT_SELECT }
                }
            }),
            this.prisma.vehicle.count({ where })
        ]);

        const result = { items, total, page, limit, totalPages: Math.ceil(total / limit) };

        try {
            await this.redisService.set(cacheKey, JSON.stringify(result), 300); // Cache for 5 mins
        } catch (err) {
            console.error('Failed to set vehicles cache:', err);
        }

        return result;
    }

    // ----------------------------------------------------------
    // DETAIL
    // ----------------------------------------------------------
    async findOne(id: string, incrementView: boolean = true) {
        const vehicle = await this.prisma.vehicle.findUnique({
            where: { id },
            include: {
                category: true,
                branch: true,
                brand: true,
                priceList: true,
                // Public route: no bookings or maintenance history, and no reviewer details.
                reviews: { select: { id: true, rating: true, comment: true, photos: true, createdAt: true, customer: { select: { fullName: true, avatarUrl: true } } }, take: 20, orderBy: { createdAt: 'desc' } }
            }
        });

        if (!vehicle)
            throw new NotFoundException('Vehicle not found');

        // Buffered in Redis, flushed to the DB in batches
        if (incrementView) this.viewCounter.record(id);

        return vehicle;
    }

    async findBySlug(slug: string, incrementView: boolean = true) {
        const cacheKey = `vehicles:slug:${slug}`;
        
        try {
            const cached = await this.redisService.get(cacheKey);
            if (cached) {
                const vehicle = JSON.parse(cached);
                if (incrementView && vehicle) this.viewCounter.record(vehicle.id);
                return vehicle;
            }
        } catch (err) {
            console.error('Failed to get vehicle from cache by slug:', err);
        }

        const vehicle = await this.prisma.vehicle.findUnique({
            where: { slug },
            include: {
                brand: true,
                branch: true,
                category: true,
                priceList: true,
                vehicleDocuments: { select: PUBLIC_DOCUMENT_SELECT },
                reviews: {
                    include: {
                        customer: { select: { fullName: true, avatarUrl: true } }
                    },
                    take: 20,
                    orderBy: {
                        createdAt: 'desc'
                    }
                }
            }
        });

        if (!vehicle) throw new NotFoundException('Vehicle not found');

        // Buffered in Redis, flushed to the DB in batches
        if (incrementView) this.viewCounter.record(vehicle.id);

        try {
            await this.redisService.set(cacheKey, JSON.stringify(vehicle), 300); // Cache for 5 mins
        } catch (err) {
            console.error('Failed to set vehicle cache by slug:', err);
        }

        return vehicle;
    }

    // ----------------------------------------------------------
    // CREATE
    // ----------------------------------------------------------
    async create(dto: CreateVehicleDto, actorId?: string) {
        let priceListId = dto.priceListId || null;
        const override = dto.overridePriceEnabled ?? false;

        if (override) {
            priceListId = null;
        } else {
            if (!priceListId || priceListId.trim() === "") {
                priceListId = null;
            }
            dto.overrideDailyRate = 0;
            dto.overrideHourlyRate = 0;
            dto.overrideWeekendRate = 0;
            dto.overrideHolidayRate = 0;
        }

        const vehicle = await this.prisma.vehicle.create({
            data: {
                name: dto.name,
                licensePlate: dto.licensePlate,
                vehicleType: dto.vehicleType,
                model: dto.model,
                year: dto.year,
                color: dto.color,
                seatCount: dto.seatCount,
                transmission: dto.transmission,
                fuelType: dto.fuelType,
                mileage: dto.mileage,
                status: dto.status ?? "AVAILABLE",

                slug: dto.slug,
                metaTitle: dto.metaTitle,
                metaDescription: dto.metaDescription,
                seoDescription: dto.seoDescription,

                photos: dto.photos ?? [],

                categoryId: dto.categoryId,
                branchId: dto.branchId,
                brandId: dto.brandId,

                priceListId,

                overridePriceEnabled: override,
                overrideDailyRate: dto.overrideDailyRate,
                overrideHourlyRate: dto.overrideHourlyRate,
                overrideWeekendRate: dto.overrideWeekendRate,
                overrideHolidayRate: dto.overrideHolidayRate
            }
        });

        await this.audit.log(actorId ?? null, 'CREATE', 'Vehicle', vehicle.id, {
            name: vehicle.name,
            licensePlate: vehicle.licensePlate
        });

        await this.clearVehicleCache();
        this.notificationGateway.emitToAll('vehicle:created', vehicle);
        return vehicle;
    }

    // ----------------------------------------------------------
    // UPDATE
    // ----------------------------------------------------------
    async update(id: string, dto: UpdateVehicleDto, actorId?: string) {
        const current = await this.findOne(id, false);

        // Status goes through the same rules as PATCH /status; echoing the current value back is a no-op.
        if (dto.status !== undefined && dto.status !== current.status) {
            await this.updateStatus(id, dto.status, actorId);
        }

        const updateData: any = {};

        // Basic fields
        Object.assign(updateData, {
            ...(dto.name !== undefined && { name: dto.name }),
            ...(dto.vehicleType !== undefined && { vehicleType: dto.vehicleType }),
            ...(dto.licensePlate !== undefined && { licensePlate: dto.licensePlate }),
            ...(dto.model !== undefined && { model: dto.model }),
            ...(dto.year !== undefined && { year: dto.year }),
            ...(dto.color !== undefined && { color: dto.color }),
            ...(dto.seatCount !== undefined && { seatCount: dto.seatCount }),
            ...(dto.transmission !== undefined && { transmission: dto.transmission }),
            ...(dto.fuelType !== undefined && { fuelType: dto.fuelType }),
            ...(dto.mileage !== undefined && { mileage: dto.mileage }),

            ...(dto.slug !== undefined && { slug: dto.slug }),
            ...(dto.metaTitle !== undefined && { metaTitle: dto.metaTitle }),
            ...(dto.metaDescription !== undefined && { metaDescription: dto.metaDescription }),
            ...(dto.seoDescription !== undefined && { seoDescription: dto.seoDescription }),

            ...(dto.photos !== undefined && { photos: dto.photos }),

            ...(dto.categoryId !== undefined && { categoryId: dto.categoryId }),
            ...(dto.branchId !== undefined && { branchId: dto.branchId }),
            ...(dto.brandId !== undefined && { brandId: dto.brandId })
        });

        // ⚡ Logic price source (priceList vs override)
        const hasPriceList = dto.priceListId && dto.priceListId !== "";
        const usingOverride = dto.overridePriceEnabled ?? current.overridePriceEnabled;

        if (usingOverride) {
            updateData.overridePriceEnabled = true;
            updateData.priceListId = null;
        } else {
            updateData.overridePriceEnabled = false;
            updateData.priceListId = hasPriceList ? dto.priceListId : null;

            updateData.overrideDailyRate = null;
            updateData.overrideHourlyRate = null;
            updateData.overrideWeekendRate = null;
            updateData.overrideHolidayRate = null;
        }

        // Override values
        if (usingOverride) {
            updateData.overrideDailyRate = dto.overrideDailyRate ?? null;
            updateData.overrideHourlyRate = dto.overrideHourlyRate ?? null;
            updateData.overrideWeekendRate = dto.overrideWeekendRate ?? null;
            updateData.overrideHolidayRate = dto.overrideHolidayRate ?? null;
        }

        const vehicle = await this.prisma.vehicle.update({
            where: { id },
            data: updateData
        });

        await this.audit.log(actorId ?? null, 'UPDATE', 'Vehicle', id, updateData);

        await this.clearVehicleCache();
        this.notificationGateway.emitToAll('vehicle:updated', vehicle);
        return vehicle;
    }

    // ----------------------------------------------------------
    /**
     * Admin sets a manual hold (UNAVAILABLE / INACTIVE / RETIRED) or releases it (AVAILABLE).
     * RENTED and MAINTENANCE are derived from handovers and maintenance tickets, so "AVAILABLE"
     * stores whatever those say (a car still out stays RENTED, one with a due ticket MAINTENANCE).
     * A hold is refused while the car is out or has bookings that have not ended yet.
     */
    async updateStatus(id: string, status: string, actorId?: string) {
        if (!(MANUAL_VEHICLE_STATUSES as readonly string[]).includes(status)) {
            throw new BadRequestException(
                `Không thể đặt trạng thái "${status}" bằng tay. Trạng thái hợp lệ: ${MANUAL_VEHICLE_STATUSES.join(', ')}. ` +
                'Xe tự chuyển sang Đang thuê khi bàn giao và sang Bảo dưỡng khi có phiếu bảo dưỡng tới hạn.',
            );
        }
        const current = await this.prisma.vehicle.findUnique({ where: { id }, select: { status: true } });
        if (!current) throw new NotFoundException('Vehicle not found');

        if (MANUAL_HOLD_STATUSES.includes(status)) {
            if (await isVehicleOut(this.prisma, id)) {
                throw new ConflictException('Xe đang được khách thuê (đã bàn giao, chưa trả). Không thể đổi trạng thái lúc này.');
            }
            const booking = await this.prisma.booking.findFirst({
                where: { vehicleId: id, status: { in: ACTIVE_BOOKING_STATUSES }, returnDate: { gt: new Date() } },
                select: { bookingCode: true, status: true },
                orderBy: { pickupDate: 'asc' },
            });
            if (booking) {
                throw new ConflictException(
                    `Xe còn đơn ${booking.bookingCode} (${booking.status}) chưa kết thúc. Hãy xử lý hoặc chuyển đơn sang xe khác trước.`,
                );
            }
        }

        const next = status === 'AVAILABLE' ? await derivedVehicleStatus(this.prisma, id, 'AVAILABLE') : status;
        const vehicle = await this.prisma.vehicle.update({
            where: { id },
            data: { status: next }
        });

        await this.audit.log(actorId ?? null, 'STATUS_UPDATE', 'Vehicle', id, { before: current.status, requested: status, status: next });

        await this.clearVehicleCache();
        this.notificationGateway.emitToAll('vehicle:status-changed', { id, status: next });
        return vehicle;
    }

    /**
     * Deletes a car that never did anything. A car with history (bookings, maintenance, reviews) cannot
     * be deleted without breaking those records, so it is retired instead (status RETIRED: hidden from
     * the catalogue, not bookable, history kept). Refused while a booking is still active.
     */
    async delete(id: string, actorId?: string) {
        const vehicle = await this.prisma.vehicle.findUnique({ where: { id }, select: { id: true, status: true } });
        if (!vehicle) throw new NotFoundException('Vehicle not found');

        const activeBooking = await this.prisma.booking.findFirst({
            where: { vehicleId: id, status: { in: ACTIVE_BOOKING_STATUSES } },
            select: { bookingCode: true, status: true }
        });
        if (activeBooking) {
            const statusMap: Record<string, string> = {
                PENDING: 'Đang chờ xác nhận',
                CONFIRMED: 'Đã xác nhận',
                CONTRACTED: 'Đã ký hợp đồng',
                ONGOING: 'Đang được thuê'
            };
            throw new ConflictException(
                `Không thể xóa xe này vì đang có đơn đặt xe đang hoạt động. ` +
                `Mã đơn: ${activeBooking.bookingCode}, Trạng thái: ${statusMap[activeBooking.status] || activeBooking.status}`
            );
        }

        const [bookings, maintenances, reviews] = await Promise.all([
            this.prisma.booking.count({ where: { vehicleId: id } }),
            this.prisma.maintenance.count({ where: { vehicleId: id } }),
            this.prisma.review.count({ where: { vehicleId: id } }),
        ]);
        if (bookings + maintenances + reviews > 0) {
            const retired = await this.prisma.vehicle.update({ where: { id }, data: { status: 'RETIRED' } });
            await this.audit.log(actorId ?? null, 'RETIRE', 'Vehicle', id, { before: vehicle.status, bookings, maintenances, reviews });
            await this.clearVehicleCache();
            this.notificationGateway.emitToAll('vehicle:status-changed', { id, status: 'RETIRED' });
            return {
                ...retired,
                retired: true,
                message: `Xe đã có lịch sử (${bookings} đơn, ${maintenances} phiếu bảo dưỡng, ${reviews} đánh giá) nên không xóa hẳn được. ` +
                    'Xe đã được chuyển sang "Ngừng sử dụng" (RETIRED) và ẩn khỏi danh sách cho khách.',
            };
        }

        await this.audit.log(actorId ?? null, 'DELETE', 'Vehicle', id);
        // Documents belong to the car; pricing rules and leads that point at it are unlinked by Prisma (optional relation).
        const [, deleted] = await this.prisma.$transaction([
            this.prisma.vehicleDocument.deleteMany({ where: { vehicleId: id } }),
            this.prisma.vehicle.delete({ where: { id } }),
        ]);
        await this.clearVehicleCache();
        this.notificationGateway.emitToAll('vehicle:deleted', { id });
        return deleted;
    }

    async findByBranch(branchId: string) {
        return this.prisma.vehicle.findMany({
            where: { branchId },
            include: {
                category: true,
                brand: true,
                priceList: true
            }
        });
    }
}
