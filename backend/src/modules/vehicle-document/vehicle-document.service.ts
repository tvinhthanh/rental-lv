import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { RedisService } from '@/shared/redis/redis.service';
import { CreateVehicleDocumentDto } from './dto/create-vehicle-document.dto';
import { UpdateVehicleDocumentDto } from './dto/update-vehicle-document.dto';
import { VehicleDocumentQueryDto } from './dto/vehicle-document-query.dto';
import { paginate } from '@/common/utils/pagination';

/** undefined → leave unchanged; null or '' → clear; otherwise the date. */
const dateOrClear = (v: string | null | undefined) => (v === undefined ? undefined : v === null || v === '' ? null : new Date(v));

@Injectable()
export class VehicleDocumentService {
    constructor(
        private prisma: PrismaService,
        private audit: AuditLogService,
        private redis: RedisService,
    ) { }

    /** Documents decide which vehicles customers can see, so cached vehicle lists are stale after a change. */
    private async clearVehicleListCache() {
        try {
            const client = this.redis.getClient();
            if (client?.status !== 'ready') return;
            const keys = await client.keys('vehicles:list:*');
            if (keys.length) await client.del(...keys);
        } catch {
            // Cache entries expire after 5 minutes anyway.
        }
    }

    /** branchId: limit to vehicles stationed at this branch (employees). */
    async findAll(query: VehicleDocumentQueryDto, branchId?: string) {
        const { page, limit, skip } = paginate(query);

        const where: any = {};
        if (branchId) where.vehicle = { is: { branchId } };

        if (query.vehicleId) where.vehicleId = query.vehicleId;
        if (query.docType) where.docType = query.docType;

        const [items, total] = await this.prisma.$transaction([
            this.prisma.vehicleDocument.findMany({
                where,
                skip,
                take: limit,
                orderBy: { createdAt: 'desc' },
                include: {
                    vehicle: {
                        select: {
                            id: true,
                            name: true,
                            licensePlate: true
                        }
                    }
                }
            }),
            this.prisma.vehicleDocument.count({ where })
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
        const doc = await this.prisma.vehicleDocument.findUnique({
            where: { id },
            include: {
                vehicle: { select: { id: true, name: true, licensePlate: true, branchId: true } }
            }
        });
        if (!doc) throw new NotFoundException('Vehicle document not found');
        return doc;
    }

    async create(dto: CreateVehicleDocumentDto, actorId?: string) {
        // Validate vehicle exists
        const vehicle = await this.prisma.vehicle.findUnique({
            where: { id: dto.vehicleId }
        });
        if (!vehicle) {
            throw new BadRequestException('Vehicle not found');
        }

        const doc = await this.prisma.vehicleDocument.create({
            data: {
                vehicleId: dto.vehicleId,
                docType: dto.docType,
                documentName: dto.documentName,
                number: dto.number,
                fileUrl: dto.fileUrl,
                issuedAt: dto.issuedAt ? new Date(dto.issuedAt) : undefined,
                expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : undefined,
                notes: dto.notes
            },
            include: {
                vehicle: { select: { id: true, name: true, licensePlate: true, branchId: true } }
            }
        });

        await this.audit.log(actorId ?? null, 'CREATE', 'VehicleDocument', doc.id, doc);
        await this.clearVehicleListCache();
        return doc;
    }

    async update(id: string, dto: UpdateVehicleDocumentDto, actorId?: string) {
        const existing = await this.findOne(id);

        const doc = await this.prisma.vehicleDocument.update({
            where: { id },
            data: {
                docType: dto.docType,
                documentName: dto.documentName,
                number: dto.number,
                fileUrl: dto.fileUrl,
                // null or '' clears the date (it used to be ignored, so an expiry could never be removed).
                issuedAt: dateOrClear(dto.issuedAt),
                expiresAt: dateOrClear(dto.expiresAt),
                notes: dto.notes
            },
            include: {
                vehicle: { select: { id: true, name: true, licensePlate: true, branchId: true } }
            }
        });

        await this.audit.log(actorId ?? null, 'UPDATE', 'VehicleDocument', id, {
            before: existing,
            after: doc
        });
        await this.clearVehicleListCache();
        return doc;
    }

    async delete(id: string, actorId?: string) {
        await this.findOne(id);
        await this.audit.log(actorId ?? null, 'DELETE', 'VehicleDocument', id);
        const deleted = await this.prisma.vehicleDocument.delete({ where: { id } });
        await this.clearVehicleListCache();
        return deleted;
    }
}

