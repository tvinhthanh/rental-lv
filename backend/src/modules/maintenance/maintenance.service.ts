import { ConflictException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { RedisService } from '@/shared/redis/redis.service';
import { paginate } from '@/common/utils/pagination';
import { AuditLogService } from '../audit-log/audit-log.service';
import { CreateMaintenanceDto } from './dto/create-maintenance.dto';
import { UpdateMaintenanceDto } from './dto/update-maintenance.dto';
import { MaintenanceQueryDto } from './dto/maintenance-query.dto';
import {
    ACTIVE_BOOKING_STATUSES,
    OPEN_MAINTENANCE_STATUSES,
    clearVehicleCache,
    isVehicleOut,
    syncVehicleStatus,
} from '../vehicle/vehicle-status';

/** How often tickets whose date has come are checked, so a scheduled ticket takes the car off the road on its day. */
const DUE_SWEEP_MS = 5 * 60 * 1000;

/**
 * The vehicle's MAINTENANCE status is derived from the tickets (see vehicle-status.ts):
 * the car is in MAINTENANCE while it has an open ticket (PENDING / IN_PROGRESS) whose date has come.
 * Every write here recomputes it, so deleting, closing or rescheduling a ticket releases the car,
 * a future ticket does not block the car before its date, and a manual hold (UNAVAILABLE…) is kept.
 */
@Injectable()
export class MaintenanceService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(MaintenanceService.name);
    private sweepTimer?: NodeJS.Timeout;

    constructor(
        private prisma: PrismaService,
        private audit: AuditLogService,
        @Optional() private redis?: RedisService,
    ) { }

    onModuleInit() {
        this.sweepTimer = setInterval(() => void this.syncDueTickets().catch((e) => this.logger.warn(`due sweep failed: ${e?.message}`)), DUE_SWEEP_MS);
        this.sweepTimer.unref?.();
    }

    onModuleDestroy() {
        if (this.sweepTimer) clearInterval(this.sweepTimer);
    }

    /** Puts cars whose scheduled ticket has come due into MAINTENANCE. */
    async syncDueTickets(now = new Date()) {
        const due = await this.prisma.maintenance.findMany({
            where: { status: { in: OPEN_MAINTENANCE_STATUSES }, maintenanceDate: { lte: now }, vehicle: { is: { status: 'AVAILABLE' } } },
            select: { vehicleId: true },
            distinct: ['vehicleId'],
        });
        let changed = 0;
        for (const { vehicleId } of due) {
            const r = await syncVehicleStatus(this.prisma, vehicleId, now);
            if (r.after !== r.before) changed++;
        }
        if (changed) await clearVehicleCache(this.redis);
        return changed;
    }

    async findAll(query: MaintenanceQueryDto) {
        const { page, limit, skip } = paginate(query);

        const where: any = {};

        if (query.vehicleId) where.vehicleId = query.vehicleId;
        if (query.status) where.status = query.status;

        if (query.branchId) {
            where.vehicle = {
                branchId: query.branchId
            };
        }

        if (query.search) {
            where.OR = [
                { title: { contains: query.search, mode: 'insensitive' } },
                { description: { contains: query.search, mode: 'insensitive' } },
                { performedBy: { contains: query.search, mode: 'insensitive' } }
            ];
        }

        const [items, total] = await this.prisma.$transaction([
            this.prisma.maintenance.findMany({
                where,
                skip,
                take: limit,
                orderBy: { maintenanceDate: 'desc' },
                include: {
                    vehicle: {
                        include: {
                            branch: true,
                            category: true,
                            brand: true
                        }
                    }
                }
            }),
            this.prisma.maintenance.count({ where })
        ]);

        return {
            items,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit)
        };
    }

    async findOne(id: string) {
        const item = await this.prisma.maintenance.findUnique({ where: { id } });
        if (!item) throw new NotFoundException('Maintenance not found');
        return item;
    }

    /**
     * An open ticket must not land on a rental: refuse when an active booking covers the ticket date,
     * or the car is out on a rental and the ticket is for now.
     */
    private async assertNoRentalConflict(vehicleId: string, date: Date) {
        const booking = await this.prisma.booking.findFirst({
            where: {
                vehicleId,
                status: { in: ACTIVE_BOOKING_STATUSES },
                pickupDate: { lte: date },
                returnDate: { gt: date },
            },
            select: { bookingCode: true, status: true },
        });
        if (booking) {
            throw new ConflictException(
                `Xe có đơn ${booking.bookingCode} (${booking.status}) trong thời gian bảo dưỡng. Hãy đổi ngày bảo dưỡng hoặc xử lý đơn trước.`,
            );
        }
        if (date.getTime() <= Date.now() && (await isVehicleOut(this.prisma, vehicleId))) {
            throw new ConflictException('Xe đang được khách thuê, chưa trả xe. Không thể bắt đầu bảo dưỡng lúc này.');
        }
    }

    private async afterTicketChange(vehicleId: string) {
        const r = await syncVehicleStatus(this.prisma, vehicleId);
        if (r.after !== r.before) await clearVehicleCache(this.redis);
    }

    async create(dto: CreateMaintenanceDto, actorId?: string) {
        // Validate vehicle exists
        const vehicle = await this.prisma.vehicle.findUnique({ where: { id: dto.vehicleId } });
        if (!vehicle) throw new NotFoundException('Vehicle not found');

        const status = dto.status ?? 'PENDING';
        const maintenanceDate = new Date(dto.maintenanceDate);
        if (OPEN_MAINTENANCE_STATUSES.includes(status)) await this.assertNoRentalConflict(dto.vehicleId, maintenanceDate);

        const maintenance = await this.prisma.maintenance.create({
            data: {
                vehicleId: dto.vehicleId,
                title: dto.title,
                description: dto.description,
                maintenanceDate,
                odometer: dto.odometer,
                performedBy: dto.performedBy,
                cost: dto.cost,
                status,
                nextMaintenanceAt: dto.nextMaintenanceAt
                    ? new Date(dto.nextMaintenanceAt)
                    : undefined,
            }
        });

        await this.afterTicketChange(dto.vehicleId);

        await this.audit.log(
            actorId ?? null,
            'CREATE',
            'Maintenance',
            maintenance.id,
            maintenance
        );

        return maintenance;
    }

    async update(id: string, dto: UpdateMaintenanceDto, actorId?: string) {
        const before = await this.findOne(id);

        const status = dto.status ?? before.status;
        const maintenanceDate = dto.maintenanceDate ? new Date(dto.maintenanceDate) : before.maintenanceDate;
        const reopensOrMoves = OPEN_MAINTENANCE_STATUSES.includes(status)
            && (!OPEN_MAINTENANCE_STATUSES.includes(before.status) || maintenanceDate.getTime() !== before.maintenanceDate.getTime());
        if (reopensOrMoves) await this.assertNoRentalConflict(before.vehicleId, maintenanceDate);

        const updated = await this.prisma.maintenance.update({
            where: { id },
            data: {
                title: dto.title,
                description: dto.description,
                maintenanceDate: dto.maintenanceDate ? maintenanceDate : undefined,
                odometer: dto.odometer,
                performedBy: dto.performedBy,
                cost: dto.cost,
                status: dto.status,
                nextMaintenanceAt: dto.nextMaintenanceAt ? new Date(dto.nextMaintenanceAt) : undefined
            }
        });

        await this.afterTicketChange(before.vehicleId);

        await this.audit.log(actorId ?? null, 'UPDATE', 'Maintenance', id, { before, after: updated });
        return updated;
    }

    async delete(id: string, actorId?: string) {
        const ticket = await this.findOne(id);
        const deleted = await this.prisma.maintenance.delete({ where: { id } });
        await this.afterTicketChange(ticket.vehicleId);
        await this.audit.log(actorId ?? null, 'DELETE', 'Maintenance', id, ticket);
        return deleted;
    }

    async findByBranch(branchId: string) {
        return this.prisma.maintenance.findMany({
            where: {
                vehicle: {
                    branchId: branchId,
                },
            },
            include: {
                vehicle: true,
            }
        });
    }

    async findByStatus(branchId: string, status: string) {
        return this.prisma.maintenance.findMany({
            where: {
                vehicle: {
                    branchId: branchId,
                    status: status,
                }
            }
        });
    }

    async findByVehicle(vehicleId: string) {
        return this.prisma.maintenance.findMany({ where: { vehicleId } });
    }

    /** Closes the ticket; the car goes back to whatever the remaining tickets / rentals / manual hold say. */
    async completeMaintenance(id: string, actorId?: string) {
        const maintenance = await this.findOne(id);

        const updated = await this.prisma.maintenance.update({
            where: { id },
            data: {
                status: "DONE",
                updatedAt: new Date(),
            },
        });

        await this.afterTicketChange(maintenance.vehicleId);
        await this.audit.log(actorId ?? null, 'COMPLETE', 'Maintenance', id, { before: maintenance.status, after: 'DONE' });

        return updated;
    }

}
