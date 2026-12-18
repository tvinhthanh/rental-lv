import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PromotionService } from '@/modules/promotion/promotion.service';
import { CreatePromotionDto } from '@/modules/promotion/dto/create-promotion.dto';
import { UpdatePromotionDto } from '@/modules/promotion/dto/update-promotion.dto';
import { auditMock, createPrismaMock, oid, PrismaMock } from '../helpers/prisma-mock';

const errorsOf = async (cls: any, body: any) =>
    (await validate(plainToInstance(cls, body), { whitelist: true })).map((e) => e.property);

describe('PromotionService', () => {
    let prisma: PrismaMock;
    let service: PromotionService;
    const ID = oid(0x50);
    const existing = {
        id: ID, code: 'SALE', name: 'Sale', discountPercent: 10, discountAmount: null, usageLimit: 10, usedCount: 4,
        startDate: new Date('2026-12-01'), endDate: new Date('2026-12-31'), status: 'ACTIVE',
    };

    beforeEach(() => {
        prisma = createPrismaMock();
        service = new PromotionService(prisma, auditMock());
        prisma.promotion.findUnique.mockImplementation(async ({ where }: any) => (where.id === ID ? { ...existing } : null));
    });

    describe('DTO validation', () => {
        it('status must be ACTIVE or INACTIVE', async () => {
            expect(await errorsOf(CreatePromotionDto, { code: 'A1', name: 'n', discountPercent: 10, status: 'whatever' })).toContain('status');
            expect(await errorsOf(CreatePromotionDto, { code: 'A1', name: 'n', discountPercent: 10, status: 'INACTIVE' })).toEqual([]);
        });

        it('update accepts null / "" to clear dates and the usage limit', async () => {
            expect(await errorsOf(UpdatePromotionDto, { endDate: '', startDate: null, usageLimit: null })).toEqual([]);
            expect(plainToInstance(UpdatePromotionDto, { endDate: '' }).endDate).toBeNull();
        });
    });

    describe('create', () => {
        it('refuses both discount kinds at once, and a zero discount', async () => {
            await expect(service.create({ code: 'X', name: 'x', discountPercent: 10, discountAmount: 9_999_999 } as any)).rejects.toThrow('đúng một kiểu');
            await expect(service.create({ code: 'X', name: 'x', discountPercent: 0 } as any)).rejects.toThrow('discountPercent');
            await expect(service.create({ code: 'X', name: 'x', discountAmount: 0 } as any)).rejects.toThrow('discountAmount');
        });
    });

    describe('update', () => {
        it('sending only an amount switches the promotion to a fixed amount', async () => {
            await service.update(ID, { discountAmount: 50_000 } as any);
            expect(prisma.promotion.update.mock.calls[0][0].data).toMatchObject({ discountPercent: null, discountAmount: 50_000 });
        });

        it('null clears the end date and the usage limit; undefined keeps them', async () => {
            await service.update(ID, { endDate: null, usageLimit: null } as any);
            expect(prisma.promotion.update.mock.calls[0][0].data).toMatchObject({ endDate: null, usageLimit: null, startDate: existing.startDate });
        });

        it('refuses a usage limit below the uses already taken', async () => {
            await expect(service.update(ID, { usageLimit: 3 } as any)).rejects.toThrow('usageLimit');
            await expect(service.update(ID, { usageLimit: 4 } as any)).resolves.toBeDefined();
        });

        it('refuses both kinds sent together', async () => {
            await expect(service.update(ID, { discountPercent: 5, discountAmount: 5 } as any)).rejects.toThrow('đúng một kiểu');
        });
    });

    describe('public list', () => {
        it('only usable promotions, without usage counters; status filter ignored; used-up codes hidden', async () => {
            prisma.promotion.findMany.mockResolvedValue([
                { id: 'a', code: 'A', usageLimit: null, usedCount: 7 },
                { id: 'b', code: 'B', usageLimit: 5, usedCount: 5 },
            ]);
            prisma.promotion.count.mockResolvedValue(2);
            const res = await service.findPublic({ status: 'INACTIVE' } as any);
            const where = prisma.promotion.findMany.mock.calls[0][0].where;
            expect(where.status).toBe('ACTIVE');
            expect(JSON.stringify(where.AND)).toContain('isSet');
            expect(res.items).toEqual([{ id: 'a', code: 'A' }]);
        });

        it('detail of an inactive (not found by the active filter) promotion is 404', async () => {
            prisma.promotion.findFirst.mockResolvedValue(null);
            await expect(service.findOnePublic(ID)).rejects.toThrow('not found');
        });
    });
});
