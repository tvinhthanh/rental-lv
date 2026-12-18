import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/**
 * Segment conditions are a small, fixed vocabulary. The server builds the Prisma `where` from them;
 * the stored JSON is never passed to Prisma as is (unknown fields gave 500s, `{}` matched everyone,
 * and operators could reach any customer field).
 *
 *   loyaltyTiers      string[]  BASIC | SILVER | GOLD | VIP
 *   membershipTiers   string[]  BASIC | PREMIUM | VIP (paid plans count only while not expired)
 *   minTotalSpent / maxTotalSpent        number ≥ 0 (VND)
 *   minLoyaltyPoints / maxLoyaltyPoints  integer ≥ 0
 *   isCorporate / isVerified             boolean
 *   createdAfter / createdBefore         ISO date (customer since)
 *
 * At least one condition is required, so a segment can never silently mean "every customer".
 */
export const LOYALTY_TIERS = ['BASIC', 'SILVER', 'GOLD', 'VIP'];
export const MEMBERSHIP_TIERS = ['BASIC', 'PREMIUM', 'VIP'];

export interface SegmentConditions {
    loyaltyTiers?: string[];
    membershipTiers?: string[];
    minTotalSpent?: number;
    maxTotalSpent?: number;
    minLoyaltyPoints?: number;
    maxLoyaltyPoints?: number;
    isCorporate?: boolean;
    isVerified?: boolean;
    createdAfter?: string;
    createdBefore?: string;
}

const KEYS = [
    'loyaltyTiers',
    'membershipTiers',
    'minTotalSpent',
    'maxTotalSpent',
    'minLoyaltyPoints',
    'maxLoyaltyPoints',
    'isCorporate',
    'isVerified',
    'createdAfter',
    'createdBefore'
] as const;

const bad = (msg: string) => new BadRequestException(`Điều kiện phân khúc không hợp lệ: ${msg}`);

function tierList(key: string, v: unknown, allowed: string[]) {
    if (!Array.isArray(v) || v.length === 0 || v.some((t) => typeof t !== 'string' || !allowed.includes(t))) {
        throw bad(`${key} phải là danh sách khác rỗng gồm ${allowed.join(', ')}`);
    }
    return [...new Set(v as string[])];
}

function amount(key: string, v: unknown, integer = false) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || (integer && !Number.isInteger(v))) {
        throw bad(`${key} phải là số ${integer ? 'nguyên ' : ''}không âm`);
    }
    return v;
}

function date(key: string, v: unknown) {
    const d = typeof v === 'string' ? new Date(v) : null;
    if (!d || Number.isNaN(d.getTime())) throw bad(`${key} phải là ngày hợp lệ`);
    return d;
}

/** Validates and normalises stored conditions. Throws 400 on anything outside the vocabulary. */
export function parseSegmentConditions(raw: unknown): SegmentConditions {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw bad('phải là một object');
    const unknown = Object.keys(raw).filter((k) => !(KEYS as readonly string[]).includes(k));
    if (unknown.length) throw bad(`không hỗ trợ trường ${unknown.join(', ')} (chỉ dùng: ${KEYS.join(', ')})`);

    const r = raw as Record<string, unknown>;
    const out: SegmentConditions = {};
    if (r.loyaltyTiers !== undefined) out.loyaltyTiers = tierList('loyaltyTiers', r.loyaltyTiers, LOYALTY_TIERS);
    if (r.membershipTiers !== undefined) out.membershipTiers = tierList('membershipTiers', r.membershipTiers, MEMBERSHIP_TIERS);
    if (r.minTotalSpent !== undefined) out.minTotalSpent = amount('minTotalSpent', r.minTotalSpent);
    if (r.maxTotalSpent !== undefined) out.maxTotalSpent = amount('maxTotalSpent', r.maxTotalSpent);
    if (r.minLoyaltyPoints !== undefined) out.minLoyaltyPoints = amount('minLoyaltyPoints', r.minLoyaltyPoints, true);
    if (r.maxLoyaltyPoints !== undefined) out.maxLoyaltyPoints = amount('maxLoyaltyPoints', r.maxLoyaltyPoints, true);
    for (const k of ['isCorporate', 'isVerified'] as const) {
        if (r[k] !== undefined) {
            if (typeof r[k] !== 'boolean') throw bad(`${k} phải là true/false`);
            out[k] = r[k] as boolean;
        }
    }
    if (r.createdAfter !== undefined) out.createdAfter = date('createdAfter', r.createdAfter).toISOString();
    if (r.createdBefore !== undefined) out.createdBefore = date('createdBefore', r.createdBefore).toISOString();

    if (out.minTotalSpent !== undefined && out.maxTotalSpent !== undefined && out.minTotalSpent > out.maxTotalSpent) {
        throw bad('minTotalSpent lớn hơn maxTotalSpent');
    }
    if (out.minLoyaltyPoints !== undefined && out.maxLoyaltyPoints !== undefined && out.minLoyaltyPoints > out.maxLoyaltyPoints) {
        throw bad('minLoyaltyPoints lớn hơn maxLoyaltyPoints');
    }
    if (out.createdAfter && out.createdBefore && out.createdAfter > out.createdBefore) throw bad('createdAfter sau createdBefore');
    if (Object.keys(out).length === 0) throw bad('cần ít nhất một điều kiện');
    return out;
}

/** Prisma filter for the customers of a segment. `now` decides which paid plans are still active. */
export function buildSegmentWhere(raw: unknown, now = new Date()): Prisma.CustomerWhereInput {
    const c = parseSegmentConditions(raw);
    const and: Prisma.CustomerWhereInput[] = [];

    if (c.loyaltyTiers) and.push({ loyaltyTier: { in: c.loyaltyTiers } });
    if (c.membershipTiers) {
        const paid = c.membershipTiers.filter((t) => t !== 'BASIC');
        const or: Prisma.CustomerWhereInput[] = [];
        if (paid.length) or.push({ membershipTier: { in: paid }, membershipExpiresAt: { gt: now } });
        // BASIC = no paid plan right now (never had one, or it ran out).
        if (c.membershipTiers.includes('BASIC')) {
            or.push(
                { membershipTier: 'BASIC' },
                { membershipExpiresAt: null },
                { membershipExpiresAt: { isSet: false } },
                { membershipExpiresAt: { lte: now } }
            );
        }
        and.push({ OR: or });
    }
    if (c.minTotalSpent !== undefined || c.maxTotalSpent !== undefined) {
        and.push({ totalSpent: { ...(c.minTotalSpent !== undefined && { gte: c.minTotalSpent }), ...(c.maxTotalSpent !== undefined && { lte: c.maxTotalSpent }) } });
    }
    if (c.minLoyaltyPoints !== undefined || c.maxLoyaltyPoints !== undefined) {
        and.push({
            loyaltyPoints: { ...(c.minLoyaltyPoints !== undefined && { gte: c.minLoyaltyPoints }), ...(c.maxLoyaltyPoints !== undefined && { lte: c.maxLoyaltyPoints }) }
        });
    }
    if (c.isCorporate !== undefined) and.push({ isCorporate: c.isCorporate });
    if (c.isVerified !== undefined) and.push({ isVerified: c.isVerified });
    if (c.createdAfter || c.createdBefore) {
        and.push({ createdAt: { ...(c.createdAfter && { gte: new Date(c.createdAfter) }), ...(c.createdBefore && { lte: new Date(c.createdBefore) }) } });
    }
    return { AND: and };
}
