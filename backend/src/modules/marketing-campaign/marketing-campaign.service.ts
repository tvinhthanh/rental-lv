import { Injectable, NotFoundException, BadRequestException, ConflictException, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { buildSegmentWhere } from '../customer-segment/segment-conditions';
export { CAMPAIGN_STATUSES, SETTABLE_STATUSES } from './campaign-status';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { CreateMarketingCampaignDto } from './dto/create-marketing-campaign.dto';
import { UpdateMarketingCampaignDto } from './dto/update-marketing-campaign.dto';
import { MarketingCampaignQueryDto } from './dto/marketing-campaign-query.dto';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';

const EDITABLE = ['DRAFT', 'SCHEDULED', 'CANCELLED', 'FAILED'];
const RUNNABLE = ['DRAFT', 'SCHEDULED'];
const SCHEDULER_INTERVAL_MS = 60_000;

@Injectable()
export class MarketingCampaignService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(MarketingCampaignService.name);
    private timer?: NodeJS.Timeout;
    private ticking = false;

    constructor(
        private prisma: PrismaService,
        private audit: AuditLogService,
        @InjectQueue('marketing-queue') private marketingQueue: Queue
    ) { }

    async findAll(query: MarketingCampaignQueryDto) {
        const page = Number(query.page) > 0 ? Number(query.page) : 1;
        const limit = Number(query.limit) > 0 ? Number(query.limit) : 20;
        const skip = (page - 1) * limit;

        const where: any = {};

        if (query.search) {
            where.OR = [
                { name: { contains: query.search, mode: 'insensitive' } }
            ];
        }

        if (query.status) where.status = query.status;
        if (query.segmentId) where.segmentId = query.segmentId;

        // For MongoDB, use Promise.all instead of transaction for read operations
        const [items, total] = await Promise.all([
            this.prisma.marketingCampaign.findMany({
                where,
                skip,
                take: limit,
                orderBy: { createdAt: 'desc' },
                include: {
                    segment: true,
                    template: true
                }
            }),
            this.prisma.marketingCampaign.count({ where })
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
        const item = await this.prisma.marketingCampaign.findUnique({
            where: { id },
            include: {
                segment: true,
                template: true
            }
        });

        if (!item) {
            throw new NotFoundException('Marketing campaign not found');
        }

        return item;
    }

    /** Status / schedule rules shared by create and update. */
    private checkSchedule(status: string, scheduledAt: Date | null) {
        if (status === 'SCHEDULED') {
            if (!scheduledAt) throw new BadRequestException('Chiến dịch lên lịch cần thời gian chạy (scheduledAt)');
            if (scheduledAt.getTime() <= Date.now()) throw new BadRequestException('Thời gian lên lịch phải ở tương lai');
        }
    }

    async create(dto: CreateMarketingCampaignDto, userId?: string) {
        const scheduledAt = dto.scheduledAt ? new Date(dto.scheduledAt) : null;
        // A campaign with a time is scheduled unless the admin keeps it as a draft explicitly.
        const status = dto.status ?? (scheduledAt ? 'SCHEDULED' : 'DRAFT');
        this.checkSchedule(status, scheduledAt);

        const item = await this.prisma.marketingCampaign.create({
            data: {
                name: dto.name,
                segmentId: dto.segmentId,
                templateId: dto.templateId,
                status,
                scheduledAt
            },
            include: {
                segment: true,
                template: true
            }
        });

        if (userId) {
            await this.audit.log(userId, 'CREATE', 'MarketingCampaign', item.id, { name: item.name });
        }

        return item;
    }

    async update(id: string, dto: UpdateMarketingCampaignDto, userId?: string) {
        const existing = await this.findOne(id);
        if (!EDITABLE.includes(existing.status)) {
            throw new BadRequestException(`Không sửa được chiến dịch đang ở trạng thái ${existing.status}`);
        }

        const scheduledAt = dto.scheduledAt !== undefined ? (dto.scheduledAt ? new Date(dto.scheduledAt) : null) : existing.scheduledAt;
        const status = dto.status ?? existing.status;
        this.checkSchedule(status, scheduledAt);

        // Conditional on the status read above: a run that started meanwhile is not overwritten.
        const { count } = await this.prisma.marketingCampaign.updateMany({
            where: { id, status: existing.status },
            data: {
                ...(dto.name && { name: dto.name }),
                ...(dto.segmentId && { segmentId: dto.segmentId }),
                ...(dto.templateId && { templateId: dto.templateId }),
                status,
                scheduledAt
            }
        });
        if (count !== 1) throw new ConflictException('Chiến dịch vừa thay đổi trạng thái, vui lòng tải lại');
        const item = await this.findOne(id);

        if (userId) {
            await this.audit.log(userId, 'UPDATE', 'MarketingCampaign', item.id, { name: item.name, status });
        }

        return item;
    }

    async delete(id: string, userId?: string) {
        const existing = await this.findOne(id);
        if (existing.status === 'RUNNING') throw new BadRequestException('Chiến dịch đang chạy, không xóa được');

        await this.prisma.marketingCampaign.delete({
            where: { id }
        });

        if (userId) {
            await this.audit.log(userId, 'DELETE', 'MarketingCampaign', id);
        }

        return { success: true };
    }

    /**
     * Sends the campaign once:
     * - the recipients come from the segment's validated conditions (buildSegmentWhere), never from
     *   raw JSON; only customers with an email, each address once;
     * - the campaign is claimed with a conditional DRAFT/SCHEDULED -> RUNNING update before anything
     *   is queued, so a double click, two admins or the scheduler cannot send it twice; Bull job ids
     *   (campaign + address) also dedupe a retry;
     * - `scheduledOnly` (the scheduler) only claims SCHEDULED campaigns whose time has come.
     */
    async execute(id: string, userId?: string | null, opts: { scheduledOnly?: boolean } = {}) {
        const campaign = await this.prisma.marketingCampaign.findUnique({
            where: { id },
            include: {
                segment: true,
                template: true
            }
        });

        if (!campaign) {
            throw new NotFoundException('Marketing campaign not found');
        }
        if (!RUNNABLE.includes(campaign.status)) {
            throw new BadRequestException(`Chiến dịch đang ở trạng thái ${campaign.status}, không chạy được`);
        }

        // Invalid conditions stop here (400), before the campaign is claimed.
        const where = buildSegmentWhere(campaign.segment.conditions);
        if (!campaign.template?.content?.trim()) throw new BadRequestException('Mẫu thông báo chưa có nội dung');

        const claim = await this.prisma.marketingCampaign.updateMany({
            where: opts.scheduledOnly
                ? { id, status: 'SCHEDULED', scheduledAt: { lte: new Date() } }
                : { id, status: { in: RUNNABLE } },
            data: { status: 'RUNNING' }
        });
        if (claim.count !== 1) throw new ConflictException('Chiến dịch đã được chạy hoặc đang chạy');

        let queued = 0;
        try {
            const customers = await this.prisma.customer.findMany({ where, select: { email: true, fullName: true } });
            const recipients = new Map<string, string>();
            for (const c of customers) {
                const email = c.email?.trim().toLowerCase();
                if (email && !recipients.has(email)) recipients.set(email, c.fullName);
            }

            if (recipients.size === 0) {
                await this.prisma.marketingCampaign.updateMany({ where: { id, status: 'RUNNING' }, data: { status: campaign.status } });
                throw new BadRequestException('Không có khách hàng nào (có email) thuộc phân khúc này');
            }

            for (const [email, fullName] of recipients) {
                await this.marketingQueue.add(
                    'send-campaign-email',
                    { email, fullName, subject: campaign.template.subject, content: campaign.template.content },
                    { jobId: `campaign:${id}:${email}`, attempts: 3, backoff: 60_000, removeOnComplete: true }
                );
                queued++;
            }
        } catch (err) {
            if (!(err instanceof BadRequestException)) {
                // Some emails may already be queued: never put it back to a runnable state.
                await this.prisma.marketingCampaign.updateMany({ where: { id, status: 'RUNNING' }, data: { status: 'FAILED' } });
                this.logger.error(`Campaign ${id} failed after queueing ${queued} emails: ${(err as any)?.message ?? err}`);
            }
            throw err;
        }

        const updated = await this.prisma.marketingCampaign.update({
            where: { id },
            data: { status: 'COMPLETED' }
        });

        await this.audit.log(userId ?? null, 'EXECUTE', 'MarketingCampaign', id, {
            totalQueued: queued,
            scheduled: !!opts.scheduledOnly,
            status: 'COMPLETED'
        });

        return {
            success: true,
            totalQueued: queued,
            campaign: updated
        };
    }

    /** Runs every SCHEDULED campaign whose time has come (called every minute by the timer). */
    async runDueCampaigns(now = new Date()) {
        const due = await this.prisma.marketingCampaign.findMany({
            where: { status: 'SCHEDULED', scheduledAt: { lte: now } },
            select: { id: true }
        });
        for (const c of due) {
            try {
                await this.execute(c.id, null, { scheduledOnly: true });
            } catch (err: any) {
                this.logger.warn(`Scheduled campaign ${c.id} not run: ${err?.message ?? err}`);
                // A campaign that cannot run (bad segment, no recipients) must not be retried every minute.
                if (err instanceof BadRequestException) {
                    await this.prisma.marketingCampaign.updateMany({ where: { id: c.id, status: 'SCHEDULED' }, data: { status: 'FAILED' } });
                }
            }
        }
        return due.length;
    }

    onModuleInit() {
        // MARKETING_SCHEDULER=off disables it (e.g. on extra instances; the claim makes running it on
        // several instances safe anyway).
        if (/^(off|false|0)$/i.test(process.env.MARKETING_SCHEDULER ?? '')) return;
        this.timer = setInterval(() => {
            if (this.ticking) return;
            this.ticking = true;
            this.runDueCampaigns()
                .catch((err) => this.logger.error(`Campaign scheduler: ${err?.message ?? err}`))
                .finally(() => (this.ticking = false));
        }, SCHEDULER_INTERVAL_MS);
        this.timer.unref?.();
    }

    onModuleDestroy() {
        if (this.timer) clearInterval(this.timer);
    }
}
