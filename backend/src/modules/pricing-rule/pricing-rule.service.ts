import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { CreatePricingRuleDto } from './dto/create-pricing-rule.dto';
import { UpdatePricingRuleDto } from './dto/update-pricing-rule.dto';
import { PricingRuleQueryDto } from './dto/pricing-rule-query.dto';

@Injectable()
export class PricingRuleService {
    constructor(
        private prisma: PrismaService,
        private audit: AuditLogService
    ) { }

    private validateDateRange(start?: Date | null, end?: Date | null) {
        if (start && end && start > end) {
            throw new BadRequestException('Start date must be before end date');
        }
    }

    async findAll(query: PricingRuleQueryDto) {
        const page = Number(query.page) > 0 ? Number(query.page) : 1;
        const limit = Number(query.limit) > 0 ? Number(query.limit) : 20;
        const skip = (page - 1) * limit;

        const where: any = {};

        if (query.search) {
            where.OR = [
                { name: { contains: query.search, mode: 'insensitive' } }
            ];
        }

        if (query.categoryId) where.categoryId = query.categoryId;
        if (query.type) where.type = query.type;

        const [items, total] = await this.prisma.$transaction([
            this.prisma.pricingRule.findMany({
                where,
                skip,
                take: limit,
                orderBy: { createdAt: 'desc' },
                include: {
                    category: {
                        select: { id: true, name: true }
                    }
                }
            }),
            this.prisma.pricingRule.count({ where })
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
        const item = await this.prisma.pricingRule.findUnique({
            where: { id },
            include: {
                category: true
            }
        });

        if (!item) {
            throw new NotFoundException('Pricing rule not found');
        }

        return item;
    }

    /**
     * The rule as it will be stored must make sense: a surcharge (> 0), a category that exists,
     * and dates that the type needs (holiday: both, seasonal: at least one).
     */
    private async validateRule(rule: {
        categoryId?: string | null; type: string; percent?: number | null; amount?: number | null;
        startDate?: Date | null; endDate?: Date | null;
    }) {
        if (!((rule.percent ?? 0) > 0) && !((rule.amount ?? 0) > 0)) {
            throw new BadRequestException('Need percent or amount');
        }
        this.validateDateRange(rule.startDate, rule.endDate);
        if (rule.type === 'holiday' && !(rule.startDate && rule.endDate)) {
            throw new BadRequestException('Quy tắc ngày lễ cần ngày bắt đầu và ngày kết thúc');
        }
        if (rule.type === 'seasonal' && !rule.startDate && !rule.endDate) {
            throw new BadRequestException('Quy tắc theo mùa cần ít nhất một mốc ngày');
        }
        if (rule.categoryId) {
            const exists = /^[0-9a-f]{24}$/i.test(rule.categoryId)
                && await this.prisma.vehicleCategory.findUnique({ where: { id: rule.categoryId }, select: { id: true } });
            if (!exists) throw new BadRequestException('Danh mục xe không tồn tại');
        }
    }

    async create(dto: CreatePricingRuleDto, userId?: string) {
        const startDate = dto.startDate ? new Date(dto.startDate) : null;
        const endDate = dto.endDate ? new Date(dto.endDate) : null;
        await this.validateRule({ ...dto, startDate, endDate });

        const item = await this.prisma.pricingRule.create({
            data: {
                categoryId: dto.categoryId,
                name: dto.name,
                type: dto.type,
                percent: dto.percent,
                amount: dto.amount,
                startDate,
                endDate
            },
            include: {
                category: true
            }
        });

        if (userId) {
            await this.audit.log(userId, 'CREATE', 'PricingRule', item.id, { name: item.name });
        }

        return item;
    }

    async update(id: string, dto: UpdatePricingRuleDto, userId?: string) {
        const existing = await this.findOne(id);

        // undefined = unchanged, null = cleared.
        const pick = <T>(v: T | null | undefined, old: T | null) => (v === undefined ? old : v);
        const toDate = (v: string | null | undefined, old: Date | null) => (v === undefined ? old : v ? new Date(v) : null);
        const next = {
            categoryId: dto.categoryId || existing.categoryId,
            type: dto.type || existing.type,
            percent: pick(dto.percent, existing.percent),
            amount: pick(dto.amount, existing.amount),
            startDate: toDate(dto.startDate, existing.startDate),
            endDate: toDate(dto.endDate, existing.endDate),
        };
        await this.validateRule(next);

        const item = await this.prisma.pricingRule.update({
            where: { id },
            data: {
                ...next,
                ...(dto.name && { name: dto.name }),
            },
            include: {
                category: true
            }
        });

        if (userId) {
            await this.audit.log(userId, 'UPDATE', 'PricingRule', item.id, { name: item.name });
        }

        return item;
    }

    async delete(id: string, userId?: string) {
        await this.findOne(id);

        await this.prisma.pricingRule.delete({
            where: { id }
        });

        if (userId) {
            await this.audit.log(userId, 'DELETE', 'PricingRule', id);
        }

        return { success: true };
    }
}

