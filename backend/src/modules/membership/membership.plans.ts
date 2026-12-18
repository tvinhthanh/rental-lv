/**
 * Paid membership plans. Prices live on the server so the client cannot choose what it pays.
 * Only the booking discount is enforced by the system; the other features are service promises.
 */
export type PaidTier = 'PREMIUM' | 'VIP';

export interface MembershipPlan {
    tier: PaidTier;
    name: string;
    monthlyPrice: number;
    discountPercent: number;
    features: string[];
}

export const MEMBERSHIP_PLANS: Record<PaidTier, MembershipPlan> = {
    PREMIUM: {
        tier: 'PREMIUM',
        name: 'Gói Premium',
        monthlyPrice: 299_000,
        discountPercent: 10,
        features: ['Giảm 10% giá thuê mỗi lần đặt xe', 'Ưu tiên đặt xe', 'Hỗ trợ 24/7', 'Thanh toán linh hoạt'],
    },
    VIP: {
        tier: 'VIP',
        name: 'Gói VIP',
        monthlyPrice: 599_000,
        discountPercent: 20,
        features: ['Giảm 20% giá thuê mỗi lần đặt xe', 'Ưu tiên cao nhất', 'Hỗ trợ VIP 24/7', 'Giao xe tận nơi miễn phí', 'Quà tặng đặc biệt'],
    },
};

/** Purchasable durations, in months. */
export const MEMBERSHIP_PERIODS = [1, 3, 6, 12];

export const TIER_RANK: Record<string, number> = { BASIC: 0, PREMIUM: 1, VIP: 2 };

export const isPaidTier = (t: string): t is PaidTier => t in MEMBERSHIP_PLANS;

/** A paid tier counts only while it has a future expiry date (legacy rows without one are inactive). */
export function isMembershipActive(c: { membershipTier: string; membershipExpiresAt: Date | null }, now = new Date()) {
    return isPaidTier(c.membershipTier) && !!c.membershipExpiresAt && c.membershipExpiresAt > now;
}

export function memberDiscountPercent(c: { membershipTier: string; membershipExpiresAt: Date | null } | null | undefined) {
    return c && isMembershipActive(c) ? MEMBERSHIP_PLANS[c.membershipTier as PaidTier].discountPercent : 0;
}

export function addMonths(date: Date, months: number) {
    const d = new Date(date);
    const day = d.getDate();
    d.setMonth(d.getMonth() + months);
    // 31 Jan + 1 month → end of February instead of rolling into March
    if (d.getDate() < day) d.setDate(0);
    return d;
}

/** Points-based loyalty tier (separate from the paid plan). */
export function loyaltyTierFor(points: number) {
    return points > 50_000_000 ? 'VIP' : points > 20_000_000 ? 'GOLD' : points > 5_000_000 ? 'SILVER' : 'BASIC';
}

/**
 * The customer's plan after a paid order of `months` of `tier` is activated. No paid time is lost:
 * - nothing active, or it has run out: the new plan starts now;
 * - same plan still running: the new months are added after it;
 * - upgrade: the new plan starts now and the unused part of the old one is converted, by price,
 *   into extra time on the new plan;
 * - an order for a lower plan confirmed while a higher one runs (it was created before the upgrade):
 *   the higher plan stays and the bought months are converted, by price, into time on it.
 * `startsAt`/`expiresAt` describe the period this order paid for, as stored on the order.
 */
export function planAfterPurchase(
    current: { membershipTier: string; membershipExpiresAt: Date | null },
    tier: PaidTier,
    months: number,
    now = new Date(),
): { tier: PaidTier; startsAt: Date; expiresAt: Date } {
    if (!isMembershipActive(current, now)) return { tier, startsAt: now, expiresAt: addMonths(now, months) };

    const curTier = current.membershipTier as PaidTier;
    const curEnd = current.membershipExpiresAt!;
    if (curTier === tier) return { tier, startsAt: curEnd, expiresAt: addMonths(curEnd, months) };

    const curPrice = MEMBERSHIP_PLANS[curTier].monthlyPrice;
    const newPrice = MEMBERSHIP_PLANS[tier].monthlyPrice;
    if (TIER_RANK[tier] > TIER_RANK[curTier]) {
        const leftMs = curEnd.getTime() - now.getTime();
        const credit = Math.floor((leftMs * curPrice) / newPrice);
        return { tier, startsAt: now, expiresAt: new Date(addMonths(now, months).getTime() + credit) };
    }
    const boughtMs = addMonths(now, months).getTime() - now.getTime();
    const extra = Math.floor((boughtMs * newPrice) / curPrice);
    return { tier: curTier, startsAt: curEnd, expiresAt: new Date(curEnd.getTime() + extra) };
}
