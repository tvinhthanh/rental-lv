import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { CreateHandoverDto } from './dto/create-handover.dto';
import { RedisService } from '@/shared/redis/redis.service';
import { MANUAL_HOLD_STATUSES, clearVehicleCache, syncVehicleStatus } from '../vehicle/vehicle-status';
import { checkVehicleDocumentsComplete } from '@/common/utils/vehicle-document-checker';

@Injectable()
export class HandoverService {
    constructor(
        private prisma: PrismaService,
        private audit: AuditLogService,
        @Optional() private redis?: RedisService
    ) { }

    async findByBooking(bookingId: string) {
        return this.prisma.handover.findUnique({
            where: { bookingId },
            include: {
                booking: {
                    include: {
                        customer: true,
                        vehicle: {
                            include: {
                                category: true,
                                branch: true
                            }
                        },
                        branch: true
                    }
                },
                employee: true
            }
        });
    }

    async create(dto: CreateHandoverDto, actorId?: string) {
        const booking = await this.prisma.booking.findUnique({
            where: { id: dto.bookingId },
            include: { deposit: true, contract: { select: { status: true } }, vehicle: { select: { status: true } } }
        });
        if (!booking) throw new NotFoundException('Booking not found');

        if (booking.status !== 'CONTRACTED') {
            throw new BadRequestException('Booking must be CONTRACTED before handover');
        }

        // The car leaves only on a contract both parties signed.
        if (booking.contract?.status !== 'SIGNED') {
            throw new BadRequestException('Hợp đồng phải được hai bên ký trước khi giao xe');
        }

        if (!booking.deposit) {
            throw new BadRequestException('Deposit must be created before handover');
        }

        const existing = await this.prisma.handover.findUnique({
            where: { bookingId: dto.bookingId }
        });

        // A car in the workshop or held by an admin does not leave.
        const vehicleStatus = booking.vehicle?.status;
        if (!existing && vehicleStatus && (vehicleStatus === 'MAINTENANCE' || MANUAL_HOLD_STATUSES.includes(vehicleStatus))) {
            throw new BadRequestException(`Xe đang ở trạng thái ${vehicleStatus}, không thể bàn giao. Hãy hoàn tất bảo dưỡng hoặc đổi xe cho đơn này.`);
        }

        // Registration and insurance must still be valid at handover and until the planned return
        // (they were checked at booking time, but may have expired or been removed since).
        if (!existing) {
            const docs = await checkVehicleDocumentsComplete(this.prisma, booking.vehicleId, booking.returnDate);
            if (!docs.isValid) {
                throw new BadRequestException(`Xe thiếu hoặc hết hạn giấy tờ: ${docs.missingDocs.join(', ')}. Không thể bàn giao.`);
            }
        }

        if (existing) {
            const updated = await this.prisma.handover.update({
                where: { bookingId: dto.bookingId },
                data: {
                    ...dto,
                    employeeId: dto.employeeId ?? existing.employeeId,
                    photoUrls: dto.photoUrls ?? existing.photoUrls
                }
            });

            await this.audit.log(actorId ?? null, 'UPDATE', 'Handover', existing.id, {
                before: existing,
                after: updated
            });

            return updated;
        }

        // Handover, booking → ONGOING and car → RENTED move together.
        const handover = await this.prisma.$transaction(async (tx) => {
            const created = await tx.handover.create({
                data: {
                    ...dto,
                    employeeId: dto.employeeId ?? null,
                    photoUrls: dto.photoUrls ?? []
                }
            });
            // Deposit was checked above; the booking is CONTRACTED, so this is the CONTRACTED → ONGOING step.
            const moved = await tx.booking.updateMany({
                where: { id: dto.bookingId, status: 'CONTRACTED' },
                data: { status: 'ONGOING' }
            });
            if (moved.count !== 1) throw new BadRequestException('Booking must be CONTRACTED before handover');
            // The car is out: RENTED (a manual hold such as UNAVAILABLE is kept, see vehicle-status.ts).
            await syncVehicleStatus(tx, booking.vehicleId);
            return created;
        });
        await clearVehicleCache(this.redis);

        await this.audit.log(actorId ?? null, 'CREATE', 'Handover', handover.id, handover);

        return handover;
    }

    async findByBranch(branchId: string) {
        const [items, total] = await Promise.all([
            this.prisma.handover.findMany({
                where: {
                    booking: {
                        branchId
                    }
                },
                include: {
                    booking: {
                        include: {
                            customer: true,
                            vehicle: {
                                include: {
                                    category: true,
                                    branch: true
                                }
                            },
                            branch: true
                        }
                    },
                    employee: true
                },
                orderBy: { createdAt: 'desc' }
            }),
            this.prisma.handover.count({
                where: {
                    booking: {
                        branchId
                    }
                }
            })
        ]);

        return {
            items,
            total
        };
    }
}