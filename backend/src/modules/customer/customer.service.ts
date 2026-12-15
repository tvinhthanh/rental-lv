import { loyaltyTierFor } from '../membership/membership.plans';
import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { AuditLogService } from '../audit-log/audit-log.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { CustomerQueryDto } from './dto/customer-query.dto';
import { PrismaService } from '@/prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { customerSearchFilter, customerSearchTokens } from './customer-search';

@Injectable()
export class CustomerService {
    constructor(
        private prisma: PrismaService,
        private audit: AuditLogService
    ) { }

    //  LIST + SEARCH + PAGINATION
    async findAll(query: CustomerQueryDto) {
        const page = Math.max(Number(query.page) || 1, 1);
        const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 100);
        const skip = (page - 1) * limit;

        const filter = query.search ? customerSearchFilter(query.search) : null;
        if (query.search && !filter) return { items: [], page, total: 0, limit, totalPages: 0 };

        if (!filter) {
            const [items, total] = await Promise.all([
                this.prisma.customer.findMany({ skip, take: limit, orderBy: { createdAt: 'desc' } }),
                // Unfiltered: MongoDB's count command reads collection metadata instead of scanning.
                this.prisma.$runCommandRaw({ count: 'Customer' }).then((r: any) => Number(r.n ?? 0)),
            ]);
            return { items, page, total, limit, totalPages: Math.ceil(total / limit) };
        }

        // Matching ids from the searchTokens index, then the rows through Prisma for the usual shape.
        const [res] = (await this.prisma.customer.aggregateRaw({
            pipeline: [
                { $match: filter as Prisma.InputJsonObject },
                { $sort: { createdAt: -1 } },
                { $facet: { ids: [{ $skip: skip }, { $limit: limit }, { $project: { _id: 1 } }], total: [{ $count: 'n' }] } },
            ],
        })) as unknown as { ids: { _id: { $oid: string } }[]; total: { n: number }[] }[];
        const ids = res?.ids.map((d) => d._id.$oid) ?? [];
        const total = res?.total[0]?.n ?? 0;
        const rows = ids.length ? await this.prisma.customer.findMany({ where: { id: { in: ids } } }) : [];
        const byId = new Map(rows.map((r) => [r.id, r]));
        const items = ids.map((id) => byId.get(id)).filter(Boolean);
        return { items, page, total, limit, totalPages: Math.ceil(total / limit) };
    }

    //  FIND ONE
    async findOne(id: string) {
        const customer = await this.prisma.customer.findUnique({
            where: { id },
            include: {
                bookings: true,
                reviews: true,
                invoices: true
            }
        });

        if (!customer) throw new NotFoundException('Customer not found');

        return customer;
    }

    //  CREATE
    async create(dto: CreateCustomerDto, actorId?: string) {
        if (dto.userId) {
            const exists = await this.prisma.customer.findUnique({
                where: { userId: dto.userId }
            });
            if (exists) throw new BadRequestException('User already linked to another customer');
        }

        const customer = await this.prisma.customer.create({
            data: {
                ...dto,
                driverLicenseExpiry: dto.driverLicenseExpiry ? new Date(dto.driverLicenseExpiry) : undefined,
                searchTokens: customerSearchTokens(dto),
            }
        });

        await this.audit.log(actorId, 'CREATE', 'Customer', customer.id, customer);

        return customer;
    }

    //  UPDATE
    async update(id: string, dto: UpdateCustomerDto, actorId?: string) {
        const before = await this.findOne(id);

        const updateData: any = {
            ...dto,
            driverLicenseExpiry: dto.driverLicenseExpiry ? new Date(dto.driverLicenseExpiry) : undefined,
            dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : undefined
        };

        // not allow update userId via DTO
        delete updateData.userId;

        if (dto.fullName !== undefined || dto.phone !== undefined || dto.email !== undefined) {
            updateData.searchTokens = customerSearchTokens({
                fullName: dto.fullName ?? before.fullName,
                phone: dto.phone ?? before.phone,
                email: dto.email ?? before.email,
            });
        }

        const updated = await this.prisma.customer.update({
            where: { id },
            data: updateData
        });

        await this.audit.log(actorId ?? null, 'UPDATE', 'Customer', id, {
            before,
            after: updated
        });

        return updated;
    }

    //  UPDATE LOYALTY POINTS + TIER
    /** Atomic increment (the read-then-write version lost points under concurrent calls). */
    async updateLoyalty(id: string, points: number, actorId?: string) {
        if (!Number.isFinite(points)) throw new BadRequestException('points must be a number');
        await this.findOne(id);
        const { loyaltyPoints } = await this.prisma.customer.update({
            where: { id },
            data: { loyaltyPoints: { increment: points } },
            select: { loyaltyPoints: true }
        });

        // Points decide the loyalty tier only; the paid plan (membershipTier) is bought separately.
        const updated = await this.prisma.customer.update({
            where: { id },
            data: { loyaltyTier: loyaltyTierFor(Math.max(loyaltyPoints, 0)), ...(loyaltyPoints < 0 && { loyaltyPoints: 0 }) }
        });

        await this.audit.log(actorId ?? null, 'LOYALTY_UPDATE', 'Customer', id, updated);
        return updated;
    }

    //  DELETE
    async delete(id: string, actorId?: string) {
        await this.audit.log(actorId ?? null, 'DELETE', 'Customer', id);

        // Cascade delete is not strong, only delete customer record
        return this.prisma.customer.delete({ where: { id } });
    }

    async getByUserId(userId: string) {
        return this.prisma.customer.findUnique({ where: { userId } });
    }

    //  UPGRADE MEMBERSHIP
}
