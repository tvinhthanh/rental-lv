import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PricingRuleService } from '@/modules/pricing-rule/pricing-rule.service';
import { CreatePricingRuleDto } from '@/modules/pricing-rule/dto/create-pricing-rule.dto';
import { CreatePriceListDto } from '@/modules/price-list/dto/create-pricelist.dto';
import { UpdatePriceListDto } from '@/modules/price-list/dto/update-pricelist.dto';
import { auditMock, createPrismaMock, oid, PrismaMock } from '../helpers/prisma-mock';

const errorsOf = async (cls: any, body: any) =>
    (await validate(plainToInstance(cls, body), { whitelist: true })).map((e) => e.property);

describe('price list / pricing rule validation', () => {
    it('price list: daily rate must be > 0, other rates ≥ 0', async () => {
        expect(await errorsOf(CreatePriceListDto, { name: 'n', dailyRate: -500_000 })).toContain('dailyRate');
        expect(await errorsOf(CreatePriceListDto, { name: 'n', dailyRate: 0 })).toContain('dailyRate');
        expect(await errorsOf(CreatePriceListDto, { name: 'n', dailyRate: 500_000, weekendRate: -1 })).toContain('weekendRate');
        expect(await errorsOf(CreatePriceListDto, { name: 'n', dailyRate: 500_000, weekendRate: null, hourlyRate: 0 })).toEqual([]);
        expect(await errorsOf(UpdatePriceListDto, { dailyRate: -1 })).toContain('dailyRate');
    });

    it('pricing rule DTO: type from the list, percent ≤ 100', async () => {
        const base = { categoryId: oid(1), name: 'r' };
        expect(await errorsOf(CreatePricingRuleDto, { ...base, type: 'whatever', percent: 10 })).toContain('type');
        expect(await errorsOf(CreatePricingRuleDto, { ...base, type: 'weekend', percent: 500 })).toContain('percent');
        expect(await errorsOf(CreatePricingRuleDto, { ...base, type: 'weekend', percent: 10 })).toEqual([]);
    });
});

describe('PricingRuleService', () => {
    let prisma: PrismaMock;
    let service: PricingRuleService;
    const CAT = oid(0xca);

    beforeEach(() => {
        prisma = createPrismaMock();
        service = new PricingRuleService(prisma, auditMock());
        prisma.vehicleCategory.findUnique.mockImplementation(async ({ where }: any) => (where.id === CAT ? { id: CAT } : null));
    });

    it('rejects an unknown category', async () => {
        await expect(service.create({ categoryId: '000000000000000000000000', name: 'r', type: 'weekend', percent: 10 } as any))
            .rejects.toThrow('Danh mục xe không tồn tại');
        await expect(service.create({ categoryId: CAT, name: 'r', type: 'weekend', percent: 10 } as any)).resolves.toBeDefined();
    });

    it('holiday rules need both dates; seasonal at least one', async () => {
        await expect(service.create({ categoryId: CAT, name: 'r', type: 'holiday', percent: 10, startDate: '2027-01-01' } as any))
            .rejects.toThrow('ngày lễ');
        await expect(service.create({ categoryId: CAT, name: 'r', type: 'seasonal', percent: 10 } as any)).rejects.toThrow('theo mùa');
    });

    it('update checks the merged rule (clearing the only surcharge is refused)', async () => {
        prisma.pricingRule.findUnique.mockResolvedValue({ id: 'r1', categoryId: CAT, type: 'weekend', percent: 10, amount: null, startDate: null, endDate: null });
        await expect(service.update('r1', { percent: null } as any)).rejects.toThrow('Need percent or amount');
        await service.update('r1', { amount: 50_000, percent: null } as any);
        expect(prisma.pricingRule.update.mock.calls[0][0].data).toMatchObject({ percent: null, amount: 50_000 });
    });
});
