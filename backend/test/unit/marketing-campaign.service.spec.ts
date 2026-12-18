import { BadRequestException, ConflictException } from '@nestjs/common';
import { MarketingCampaignService } from '@/modules/marketing-campaign/marketing-campaign.service';
import { buildSegmentWhere, parseSegmentConditions } from '@/modules/customer-segment/segment-conditions';
import { auditMock, createPrismaMock, freezeTime, PrismaMock } from '../helpers/prisma-mock';

describe('segment conditions', () => {
    it('{} (the old form default) and unknown / operator fields are refused', () => {
        expect(() => parseSegmentConditions({})).toThrow(BadRequestException);
        expect(() => parseSegmentConditions({ email: { contains: '@' } })).toThrow('không hỗ trợ');
        expect(() => parseSegmentConditions({ OR: [] })).toThrow(BadRequestException);
        expect(() => parseSegmentConditions(null)).toThrow(BadRequestException);
        expect(() => parseSegmentConditions({ loyaltyTiers: ['PLATINUM'] })).toThrow(BadRequestException);
        expect(() => parseSegmentConditions({ minTotalSpent: -1 })).toThrow(BadRequestException);
        expect(() => parseSegmentConditions({ minTotalSpent: 10, maxTotalSpent: 5 })).toThrow(BadRequestException);
    });

    it('builds the Prisma filter from the fixed vocabulary only', () => {
        const now = new Date('2026-12-18T00:00:00Z');
        expect(buildSegmentWhere({ loyaltyTiers: ['GOLD', 'VIP'], minTotalSpent: 1_000_000, isCorporate: false }, now)).toEqual({
            AND: [{ loyaltyTier: { in: ['GOLD', 'VIP'] } }, { totalSpent: { gte: 1_000_000 } }, { isCorporate: false }],
        });
        // Paid plans count only while active.
        expect(buildSegmentWhere({ membershipTiers: ['VIP'] }, now)).toEqual({
            AND: [{ OR: [{ membershipTier: { in: ['VIP'] }, membershipExpiresAt: { gt: now } }] }],
        });
    });
});

describe('MarketingCampaignService.execute', () => {
    let prisma: PrismaMock;
    let queue: { add: jest.Mock };
    let service: MarketingCampaignService;
    let campaign: any;

    beforeEach(() => {
        prisma = createPrismaMock();
        queue = { add: jest.fn(async () => ({})) };
        service = new MarketingCampaignService(prisma, auditMock(), queue as any);
        campaign = {
            id: 'm1', status: 'DRAFT', scheduledAt: null,
            segment: { conditions: { loyaltyTiers: ['GOLD'] } },
            template: { subject: 'Ưu đãi', content: '<p>Chào {{name}}</p>' },
        };
        prisma.marketingCampaign.findUnique.mockImplementation(async () => campaign);
        prisma.customer.findMany.mockResolvedValue([
            { email: 'a@example.test', fullName: 'A' },
            { email: 'A@example.test ', fullName: 'A again' },
            { email: null, fullName: 'No mail' },
            { email: 'b@example.test', fullName: 'B' },
        ]);
    });

    it('claims the campaign before queueing, queues each address once, counts only queued emails', async () => {
        const res = await service.execute('m1', 'admin');
        expect(prisma.marketingCampaign.updateMany.mock.calls[0][0]).toEqual({
            where: { id: 'm1', status: { in: ['DRAFT', 'SCHEDULED'] } }, data: { status: 'RUNNING' },
        });
        expect(prisma.customer.findMany).toHaveBeenCalledWith({
            where: { AND: [{ loyaltyTier: { in: ['GOLD'] } }] }, select: { email: true, fullName: true },
        });
        expect(queue.add).toHaveBeenCalledTimes(2);
        expect(queue.add.mock.calls.map((c) => c[2].jobId)).toEqual(['campaign:m1:a@example.test', 'campaign:m1:b@example.test']);
        expect(res.totalQueued).toBe(2);
        expect(prisma.marketingCampaign.update).toHaveBeenCalledWith({ where: { id: 'm1' }, data: { status: 'COMPLETED' } });
    });

    it('a second run (double click, two admins) loses the claim and queues nothing', async () => {
        prisma.marketingCampaign.updateMany.mockResolvedValueOnce({ count: 0 });
        await expect(service.execute('m1', 'admin')).rejects.toThrow(ConflictException);
        expect(queue.add).not.toHaveBeenCalled();
    });

    it('COMPLETED / RUNNING / CANCELLED campaigns are refused', async () => {
        for (const status of ['COMPLETED', 'RUNNING', 'CANCELLED', 'FAILED']) {
            campaign.status = status;
            await expect(service.execute('m1', 'admin')).rejects.toThrow(BadRequestException);
        }
        expect(queue.add).not.toHaveBeenCalled();
    });

    it('invalid segment conditions stop the run before it is claimed (no query with raw JSON)', async () => {
        campaign.segment.conditions = {};
        await expect(service.execute('m1', 'admin')).rejects.toThrow(BadRequestException);
        campaign.segment.conditions = { fullNam: 'x' };
        await expect(service.execute('m1', 'admin')).rejects.toThrow(BadRequestException);
        expect(prisma.marketingCampaign.updateMany).not.toHaveBeenCalled();
        expect(prisma.customer.findMany).not.toHaveBeenCalled();
    });

    it('no recipient: back to its previous status, nothing queued', async () => {
        prisma.customer.findMany.mockResolvedValue([{ email: null, fullName: 'x' }]);
        await expect(service.execute('m1', 'admin')).rejects.toThrow(BadRequestException);
        expect(prisma.marketingCampaign.updateMany).toHaveBeenLastCalledWith({ where: { id: 'm1', status: 'RUNNING' }, data: { status: 'DRAFT' } });
    });

    it('a queue failure marks it FAILED (never runnable again, emails may be out)', async () => {
        queue.add.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('redis down'));
        await expect(service.execute('m1', 'admin')).rejects.toThrow('redis down');
        expect(prisma.marketingCampaign.updateMany).toHaveBeenLastCalledWith({ where: { id: 'm1', status: 'RUNNING' }, data: { status: 'FAILED' } });
    });
});

describe('MarketingCampaignService scheduling', () => {
    let prisma: PrismaMock;
    let service: MarketingCampaignService;
    beforeEach(() => {
        prisma = createPrismaMock();
        service = new MarketingCampaignService(prisma, auditMock(), { add: jest.fn() } as any);
    });
    afterEach(() => jest.useRealTimers());

    it('SCHEDULED needs a future time; a time without status means SCHEDULED', async () => {
        freezeTime('2026-12-18T10:00:00Z');
        const base = { name: 'n', segmentId: 's', templateId: 't' };
        await expect(service.create({ ...base, status: 'SCHEDULED' })).rejects.toThrow(BadRequestException);
        await expect(service.create({ ...base, scheduledAt: '2026-12-18T09:00:00Z' })).rejects.toThrow(BadRequestException);
        await service.create({ ...base, scheduledAt: '2026-12-19T09:00:00Z' });
        expect(prisma.marketingCampaign.create.mock.calls[0][0].data).toMatchObject({ status: 'SCHEDULED' });
    });

    it('a running or completed campaign cannot be edited back to a runnable state', async () => {
        prisma.marketingCampaign.findUnique.mockResolvedValue({ id: 'm1', status: 'COMPLETED' });
        await expect(service.update('m1', { status: 'DRAFT' })).rejects.toThrow(BadRequestException);
    });

    it('runDueCampaigns claims only SCHEDULED campaigns whose time has come', async () => {
        const now = new Date('2026-12-18T10:00:00Z');
        prisma.marketingCampaign.findMany.mockResolvedValue([{ id: 'm1' }]);
        const exec = jest.spyOn(service, 'execute').mockResolvedValue({} as any);
        await service.runDueCampaigns(now);
        expect(prisma.marketingCampaign.findMany).toHaveBeenCalledWith({ where: { status: 'SCHEDULED', scheduledAt: { lte: now } }, select: { id: true } });
        expect(exec).toHaveBeenCalledWith('m1', null, { scheduledOnly: true });
    });

    it('scheduled claim is conditional on status and time', async () => {
        prisma.marketingCampaign.findUnique.mockResolvedValue({
            id: 'm1', status: 'SCHEDULED', segment: { conditions: { isVerified: true } }, template: { content: 'x' },
        });
        prisma.marketingCampaign.updateMany.mockResolvedValue({ count: 0 });
        await expect(service.execute('m1', null, { scheduledOnly: true })).rejects.toThrow(ConflictException);
        const where = prisma.marketingCampaign.updateMany.mock.calls[0][0].where;
        expect(where).toMatchObject({ id: 'm1', status: 'SCHEDULED' });
        expect(where.scheduledAt.lte).toBeInstanceOf(Date);
    });

    it('a scheduled campaign that cannot run is marked FAILED instead of retried every minute', async () => {
        prisma.marketingCampaign.findMany.mockResolvedValue([{ id: 'm1' }]);
        jest.spyOn(service, 'execute').mockRejectedValue(new BadRequestException('bad segment'));
        await service.runDueCampaigns();
        expect(prisma.marketingCampaign.updateMany).toHaveBeenCalledWith({ where: { id: 'm1', status: 'SCHEDULED' }, data: { status: 'FAILED' } });
    });
});
