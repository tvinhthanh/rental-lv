import { MEMBERSHIP_PLANS, addMonths, planAfterPurchase } from '@/modules/membership/membership.plans';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-17T03:00:00.000Z');
const P = MEMBERSHIP_PLANS.PREMIUM.monthlyPrice;
const V = MEMBERSHIP_PLANS.VIP.monthlyPrice;

describe('planAfterPurchase', () => {
    it('no active plan: starts now', () => {
        const r = planAfterPurchase({ membershipTier: 'BASIC', membershipExpiresAt: null }, 'PREMIUM', 3, NOW);
        expect(r).toEqual({ tier: 'PREMIUM', startsAt: NOW, expiresAt: addMonths(NOW, 3) });
    });

    it('an expired plan does not count', () => {
        const r = planAfterPurchase({ membershipTier: 'VIP', membershipExpiresAt: new Date(NOW.getTime() - DAY) }, 'PREMIUM', 1, NOW);
        expect(r).toEqual({ tier: 'PREMIUM', startsAt: NOW, expiresAt: addMonths(NOW, 1) });
    });

    it('same plan: appended after the current end', () => {
        const end = new Date(NOW.getTime() + 10 * DAY);
        const r = planAfterPurchase({ membershipTier: 'VIP', membershipExpiresAt: end }, 'VIP', 1, NOW);
        expect(r).toEqual({ tier: 'VIP', startsAt: end, expiresAt: addMonths(end, 1) });
    });

    it('upgrade keeps the value of the unused old plan as extra time', () => {
        const left = 300 * DAY;
        const r = planAfterPurchase({ membershipTier: 'PREMIUM', membershipExpiresAt: new Date(NOW.getTime() + left) }, 'VIP', 1, NOW);
        expect(r.tier).toBe('VIP');
        expect(r.startsAt).toEqual(NOW);
        expect(r.expiresAt.getTime()).toBe(addMonths(NOW, 1).getTime() + Math.floor((left * P) / V));
        // 300 days of Premium ≈ 150 days of VIP: far more than the 1 month bought.
        expect(r.expiresAt.getTime() - NOW.getTime()).toBeGreaterThan(170 * DAY);
    });

    it('a lower plan confirmed late never downgrades: converted into time on the running plan', () => {
        const end = new Date(NOW.getTime() + 365 * DAY);
        const r = planAfterPurchase({ membershipTier: 'VIP', membershipExpiresAt: end }, 'PREMIUM', 1, NOW);
        const bought = addMonths(NOW, 1).getTime() - NOW.getTime();
        expect(r.tier).toBe('VIP');
        expect(r.startsAt).toEqual(end);
        expect(r.expiresAt.getTime()).toBe(end.getTime() + Math.floor((bought * P) / V));
        expect(r.expiresAt > end).toBe(true);
    });
});
