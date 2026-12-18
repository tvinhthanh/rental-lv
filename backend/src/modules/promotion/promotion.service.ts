import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { CreatePromotionDto } from './dto/create-promotion.dto';
import { UpdatePromotionDto } from './dto/update-promotion.dto';
import { PromotionQueryDto } from './dto/promotion-query.dto';

@Injectable()
export class PromotionService {
    constructor(
        private prisma: PrismaService,
        private audit: AuditLogService
    ) { }

    /**
     * Exactly one kind of discount, worth something. Both used to be accepted and the server
     * silently used only the percent (the booking page showed the other one).
     */
    private ensureOneDiscount(percent: number | null | undefined, amount: number | null | undefined) {
        const hasPercent = percent != null;
        const hasAmount = amount != null;
        if (hasPercent === hasAmount) {
            throw new BadRequestException('Chọn đúng một kiểu giảm: discountPercent hoặc discountAmount');
        }
        if (hasPercent && !(percent! > 0 && percent! <= 100)) throw new BadRequestException('discountPercent phải trong (0, 100]');
        if (hasAmount && !(amount! > 0)) throw new BadRequestException('discountAmount phải lớn hơn 0');
    }

    /** Fields shown to customers and visitors (no usage counters). */
    private static readonly PUBLIC_SELECT = {
        id: true, code: true, name: true, description: true, discountPercent: true, discountAmount: true,
        startDate: true, endDate: true, status: true,
    } satisfies Prisma.PromotionSelect;

    /** Usable today: ACTIVE and inside its dates (same day bounds as BookingService.validatePromotion). */
    private activeWhere(): Prisma.PromotionWhereInput {
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);
        const todayEnd = new Date();
        todayEnd.setHours(23, 59, 59, 999);
        return {
            status: 'ACTIVE',
            AND: [
                // Unset (field missing) and null both mean "no bound" in MongoDB.
                { OR: [{ startDate: null }, { startDate: { isSet: false } }, { startDate: { lte: todayEnd } }] },
                { OR: [{ endDate: null }, { endDate: { isSet: false } }, { endDate: { gte: todayStart } }] },
            ],
        };
    }

    /** Public list: only promotions usable today, only display fields; `status` filters are ignored. */
    async findPublic(query: PromotionQueryDto) {
        const page = Number(query.page) > 0 ? Number(query.page) : 1;
        const limit = Math.min(Number(query.limit) > 0 ? Number(query.limit) : 20, 100);
        const where: Prisma.PromotionWhereInput = { ...this.activeWhere() };
        if (query.code) where.code = query.code.trim().toUpperCase();
        if (query.search) {
            where.OR = [
                { code: { contains: query.search, mode: 'insensitive' } },
                { name: { contains: query.search, mode: 'insensitive' } },
            ];
        }
        const [rows, total] = await this.prisma.$transaction([
            this.prisma.promotion.findMany({
                where, skip: (page - 1) * limit, take: limit, orderBy: { createdAt: 'desc' },
                select: { ...PromotionService.PUBLIC_SELECT, usageLimit: true, usedCount: true },
            }),
            this.prisma.promotion.count({ where }),
        ]);
        // Used-up codes are not offered (counters themselves stay private).
        const items = rows
            .filter((p) => !(p.usageLimit && p.usedCount >= p.usageLimit))
            .map(({ usageLimit: _l, usedCount: _u, ...p }) => p);
        return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
    }

    async findOnePublic(id: string) {
        if (!/^[0-9a-f]{24}$/i.test(id)) throw new NotFoundException('Promotion not found');
        const p = await this.prisma.promotion.findFirst({
            where: { id, ...this.activeWhere() },
            select: { ...PromotionService.PUBLIC_SELECT, usageLimit: true, usedCount: true },
        });
        if (!p || (p.usageLimit && p.usedCount >= p.usageLimit)) throw new NotFoundException('Promotion not found');
        const { usageLimit: _l, usedCount: _u, ...rest } = p;
        return rest;
    }

    private validateDateRange(start?: Date | null, end?: Date | null) {
        if (start && end && start > end) {
            throw new BadRequestException('Start date must be before end date');
        }
    }

    private async ensureUniqueCode(code: string, ignoreId?: string) {
        const normalized = code.toUpperCase();
        const existing = await this.prisma.promotion.findUnique({ where: { code: normalized } });
        if (existing && existing.id !== ignoreId) {
            throw new BadRequestException('Promotion code already exists');
        }
    }

    async findAll(query: PromotionQueryDto) {
        const page = Number(query.page) > 0 ? Number(query.page) : 1;
        const limit = Number(query.limit) > 0 ? Number(query.limit) : 20;
        const skip = (page - 1) * limit;

        const where: any = {};

        if (query.search) {
            where.OR = [
                { code: { contains: query.search, mode: 'insensitive' } },
                { name: { contains: query.search, mode: 'insensitive' } },
                { description: { contains: query.search, mode: 'insensitive' } }
            ];
        }

        if (query.status) where.status = query.status;
        if (query.code) {
            where.code = query.code.trim().toUpperCase();
        }

        if (query.active && query.active === 'true') {
            Object.assign(where, this.activeWhere());
        }

        const [items, total] = await this.prisma.$transaction([
            this.prisma.promotion.findMany({
                where,
                skip,
                take: limit,
                orderBy: { createdAt: 'desc' }
            }),
            this.prisma.promotion.count({ where })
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
        const promotion = await this.prisma.promotion.findUnique({ where: { id } });
        if (!promotion) throw new NotFoundException('Promotion not found');
        return promotion;
    }

    async create(dto: CreatePromotionDto, actorId?: string) {
        this.ensureOneDiscount(dto.discountPercent, dto.discountAmount);
        const code = dto.code.trim().toUpperCase();
        await this.ensureUniqueCode(code);

        const startDate = dto.startDate ? new Date(dto.startDate) : null;
        const endDate = dto.endDate ? new Date(dto.endDate) : null;
        this.validateDateRange(startDate, endDate);

        const promotion = await this.prisma.promotion.create({
            data: {
                code,
                name: dto.name,
                description: dto.description,
                discountPercent: dto.discountPercent,
                discountAmount: dto.discountAmount,
                usageLimit: dto.usageLimit,
                startDate: startDate ?? undefined,
                endDate: endDate ?? undefined,
                status: dto.status || 'ACTIVE'
            }
        });

        await this.audit.log(actorId ?? null, 'CREATE', 'Promotion', promotion.id, promotion);
        return promotion;
    }

    async update(id: string, dto: UpdatePromotionDto, actorId?: string) {
        const existing = await this.findOne(id);
        const finalCode = dto.code ? dto.code.trim().toUpperCase() : existing.code;

        if (finalCode !== existing.code) {
            await this.ensureUniqueCode(finalCode, id);
        }

        // Sending one discount kind (non-null) alone switches to it; both non-null is refused.
        let finalPercent = dto.discountPercent === undefined ? existing.discountPercent : dto.discountPercent;
        let finalAmount = dto.discountAmount === undefined ? existing.discountAmount : dto.discountAmount;
        if (dto.discountPercent != null && dto.discountAmount === undefined) finalAmount = null;
        if (dto.discountAmount != null && dto.discountPercent === undefined) finalPercent = null;
        this.ensureOneDiscount(finalPercent, finalAmount);

        // undefined = unchanged, null = removed (open-ended / unlimited).
        const pickDate = (v: string | null | undefined, old: Date | null) => (v === undefined ? old : v === null ? null : new Date(v));
        const startDate = pickDate(dto.startDate, existing.startDate);
        const endDate = pickDate(dto.endDate, existing.endDate);
        this.validateDateRange(startDate, endDate);

        const usageLimit = dto.usageLimit === undefined ? existing.usageLimit : dto.usageLimit;
        if (usageLimit != null && usageLimit < existing.usedCount) {
            throw new BadRequestException(`usageLimit không được nhỏ hơn số lượt đã dùng (${existing.usedCount})`);
        }

        const promotion = await this.prisma.promotion.update({
            where: { id },
            data: {
                code: finalCode,
                name: dto.name,
                description: dto.description,
                discountPercent: finalPercent,
                discountAmount: finalAmount,
                usageLimit,
                startDate,
                endDate,
                status: dto.status
            }
        });

        await this.audit.log(actorId ?? null, 'UPDATE', 'Promotion', id, { before: existing, after: promotion });
        return promotion;
    }

    async delete(id: string, actorId?: string) {
        await this.findOne(id);
        await this.audit.log(actorId ?? null, 'DELETE', 'Promotion', id);
        return this.prisma.promotion.delete({ where: { id } });
    }
}
