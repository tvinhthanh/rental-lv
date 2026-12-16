import { BadRequestException, ForbiddenException, HttpException, HttpStatus, Inject, Injectable, Logger, NotFoundException, Optional, forwardRef } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { RedisService } from '@/shared/redis/redis.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { NotificationGateway } from '../notification/notification.gateway';
import { AuthUser } from '@/common/access/access';
import { customerSearchTokens } from '../customer/customer-search';
import { CreateLeadDto, LEAD_STATUSES, LeadQueryDto, UpdateLeadDto } from './lead.dto';

const OPEN_STATUSES = ['NEW', 'CONTACTED'];
const SUBMITS_PER_IP_PER_HOUR = 5;
const DUPLICATE_WINDOW_MS = 24 * 3600 * 1000;

/**
 * "Call me back" requests from visitors without an account. Staff of the vehicle's branch call,
 * then mark the lead contacted, lost, or convert it into a customer profile (no account needed).
 */
@Injectable()
export class LeadService {
    private readonly logger = new Logger(LeadService.name);

    constructor(
        private prisma: PrismaService,
        private redis: RedisService,
        private audit: AuditLogService,
        @Optional() @Inject(forwardRef(() => NotificationGateway))
        private notificationGateway?: NotificationGateway,
    ) { }

    /** 0912345678 / +84 912 345 678 / 84912345678 → 0912345678. Null when not a Vietnamese number. */
    static normalizePhone(raw: string): string | null {
        let d = (raw ?? '').replace(/\D/g, '');
        if (d.startsWith('84') && d.length === 11) d = '0' + d.slice(2);
        return /^0\d{9}$/.test(d) ? d : null;
    }

    private async limitByIp(ip: string) {
        const client = this.redis.getClient();
        if (!client || client.status !== 'ready') return;
        const key = `lead:ip:${ip}`;
        const n = await client.incr(key);
        if (n === 1) await client.expire(key, 3600);
        if (n > SUBMITS_PER_IP_PER_HOUR) {
            throw new HttpException('Bạn đã gửi quá nhiều yêu cầu, vui lòng thử lại sau.', HttpStatus.TOO_MANY_REQUESTS);
        }
    }

    //  PUBLIC SUBMIT
    async submit(dto: CreateLeadDto, ip: string) {
        // Honeypot: real visitors never see the field. Answer like a success so bots learn nothing.
        if (dto.website) return { ok: true };

        const phone = LeadService.normalizePhone(dto.phone);
        if (!phone) throw new BadRequestException('Số điện thoại không hợp lệ');
        await this.limitByIp(ip);

        let branchId: string | null = null;
        let vehicleName: string | null = null;
        if (dto.vehicleId) {
            const vehicle = await this.prisma.vehicle.findUnique({ where: { id: dto.vehicleId }, select: { branchId: true, name: true } });
            if (!vehicle) throw new BadRequestException('Xe không tồn tại');
            branchId = vehicle.branchId;
            vehicleName = vehicle.name;
        }

        const data = {
            fullName: dto.fullName.trim(),
            email: dto.email?.trim() || null,
            note: dto.note?.trim() || null,
            preferredDate: dto.preferredDate ? new Date(dto.preferredDate) : null,
            vehicleId: dto.vehicleId ?? null,
            branchId,
        };

        // Same phone asking again within a day: update the open request instead of queueing a duplicate call.
        const open = await this.prisma.lead.findFirst({
            where: { phone, status: { in: OPEN_STATUSES }, createdAt: { gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) } },
            orderBy: { createdAt: 'desc' },
        });
        if (open) {
            await this.prisma.lead.update({
                where: { id: open.id },
                data: {
                    ...data,
                    vehicleId: data.vehicleId ?? open.vehicleId,
                    branchId: data.branchId ?? open.branchId,
                    note: [open.note, data.note].filter(Boolean).join('\n') || null,
                },
            });
            return { ok: true };
        }

        const lead = await this.prisma.lead.create({ data: { ...data, phone, source: 'WEBSITE' } });
        this.notifyStaff(lead.id, lead.fullName, phone, branchId, vehicleName).catch((err) =>
            this.logger.warn(`lead notification failed: ${(err as Error).message}`),
        );
        return { ok: true };
    }

    /** Employees of the branch, or every admin when the visitor did not pick a vehicle. */
    private async notifyStaff(leadId: string, name: string, phone: string, branchId: string | null, vehicleName: string | null) {
        const recipients = branchId
            ? (await this.prisma.employee.findMany({ where: { branchId, userId: { not: null } }, select: { userId: true } })).map((e) => e.userId!)
            : (await this.prisma.user.findMany({ where: { role: 'ADMIN', isActive: true }, select: { id: true } })).map((u) => u.id);
        if (!recipients.length) return;

        const title = 'Yêu cầu tư vấn mới';
        const message = `${name} (${phone}) muốn được gọi lại${vehicleName ? ` về xe ${vehicleName}` : ''}.`;
        for (const userId of recipients) this.notificationGateway?.emitToUser(userId, 'lead:created', { leadId, message });
        await this.prisma.notification.createMany({ data: recipients.map((userId) => ({ userId, title, message, status: 'UNREAD' })) });
    }

    //  STAFF SCOPE
    /** Admin: everything. Employee: own branch plus leads not tied to a branch. */
    private async scopeWhere(user: AuthUser): Promise<Prisma.LeadWhereInput> {
        if (user.role === 'ADMIN') return {};
        const employee = await this.prisma.employee.findUnique({ where: { userId: user.id }, select: { branchId: true } });
        const noBranch: Prisma.LeadWhereInput[] = [{ branchId: null }, { branchId: { isSet: false } }];
        return { OR: employee?.branchId ? [{ branchId: employee.branchId }, ...noBranch] : noBranch };
    }

    private async findScoped(id: string, user: AuthUser) {
        const lead = await this.prisma.lead.findFirst({ where: { AND: [{ id }, await this.scopeWhere(user)] } });
        if (!lead) {
            const exists = await this.prisma.lead.count({ where: { id } });
            if (exists) throw new ForbiddenException('Yêu cầu này thuộc chi nhánh khác');
            throw new NotFoundException('Lead not found');
        }
        return lead;
    }

    //  LIST
    async list(query: LeadQueryDto, user: AuthUser) {
        const page = Math.max(Number(query.page) || 1, 1);
        const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 100);
        const scope = await this.scopeWhere(user);

        const filters: Prisma.LeadWhereInput[] = [scope];
        if (query.branchId) filters.push({ branchId: query.branchId });
        if (query.search?.trim()) {
            const digits = query.search.replace(/\D/g, '');
            filters.push(
                digits.length >= 3
                    // Range on the stored local form uses the [phone, createdAt] index.
                    ? { phone: { gte: digits.startsWith('84') ? '0' + digits.slice(2) : digits, lt: (digits.startsWith('84') ? '0' + digits.slice(2) : digits) + '￿' } }
                    : { fullName: { contains: query.search.trim(), mode: 'insensitive' } },
            );
        }
        const statuses = query.status?.split(',').map((s) => s.trim()).filter((s) => (LEAD_STATUSES as readonly string[]).includes(s));
        const where: Prisma.LeadWhereInput = { AND: [...filters, ...(statuses?.length ? [{ status: { in: statuses } }] : [])] };

        const [items, total, byStatus] = await Promise.all([
            this.prisma.lead.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit,
                include: {
                    vehicle: { select: { id: true, name: true, licensePlate: true } },
                    branch: { select: { id: true, name: true } },
                    customer: { select: { id: true, fullName: true } },
                },
            }),
            this.prisma.lead.count({ where }),
            // Tab counts ignore the status filter so every tab shows its own number.
            this.prisma.lead.groupBy({ by: ['status'], where: { AND: filters }, _count: { _all: true } }),
        ]);
        const counts = Object.fromEntries(LEAD_STATUSES.map((s) => [s, 0])) as Record<string, number>;
        for (const row of byStatus) counts[row.status] = row._count._all;

        return { items, total, page, limit, totalPages: Math.ceil(total / limit), counts };
    }

    //  UPDATE (call outcome)
    async update(id: string, dto: UpdateLeadDto, user: AuthUser) {
        const lead = await this.findScoped(id, user);
        if (lead.status === 'CONVERTED') throw new BadRequestException('Yêu cầu đã chuyển thành khách hàng');

        const data: Prisma.LeadUpdateInput = { handledById: user.id };
        if (dto.contactNote !== undefined) data.contactNote = dto.contactNote.trim() || null;
        if (dto.status === 'CONTACTED') {
            data.status = 'CONTACTED';
            data.contactAttempts = { increment: 1 };
            data.contactedAt = new Date();
        } else if (dto.status === 'LOST') {
            data.status = 'LOST';
        }

        const updated = await this.prisma.lead.update({ where: { id }, data });
        await this.audit.log(user.id, 'UPDATE', 'Lead', id, { before: lead.status, after: updated.status, contactNote: updated.contactNote });
        return updated;
    }

    //  CONVERT TO CUSTOMER
    /** Reuses a customer with the same phone, otherwise creates one without an account. */
    async convert(id: string, user: AuthUser) {
        const lead = await this.findScoped(id, user);
        if (lead.status === 'CONVERTED' && lead.customerId) {
            const customer = await this.prisma.customer.findUnique({ where: { id: lead.customerId } });
            return { lead, customer, existed: true };
        }

        // searchTokens holds the phone digits, so this exact match uses the multikey index.
        const found = (await this.prisma.customer.aggregateRaw({
            pipeline: [{ $match: { searchTokens: lead.phone } }, { $sort: { createdAt: 1 } }, { $limit: 1 }, { $project: { _id: 1 } }],
        })) as unknown as { _id: { $oid: string } }[];

        let customer = found[0] ? await this.prisma.customer.findUnique({ where: { id: found[0]._id.$oid } }) : null;
        const existed = !!customer;
        if (!customer) {
            customer = await this.prisma.customer.create({
                data: {
                    fullName: lead.fullName,
                    phone: lead.phone,
                    email: lead.email,
                    searchTokens: customerSearchTokens({ fullName: lead.fullName, phone: lead.phone, email: lead.email }),
                },
            });
            await this.audit.log(user.id, 'CREATE', 'Customer', customer.id, { fromLead: id });
        }

        const updated = await this.prisma.lead.update({
            where: { id },
            data: { status: 'CONVERTED', customerId: customer.id, handledById: user.id, contactedAt: lead.contactedAt ?? new Date() },
        });
        await this.audit.log(user.id, 'CONVERT', 'Lead', id, { customerId: customer.id, existed });
        return { lead: updated, customer, existed };
    }
}
