/**
 * One-off data fix after splitting the paid plan from the loyalty tier.
 *  - loyaltyTier is recomputed from loyaltyPoints for every customer.
 *  - membershipTier values that were really loyalty tiers (SILVER/GOLD) go back to BASIC.
 *  - PREMIUM/VIP without an expiry date were set by the old free "upgrade" button (no payment):
 *    they are reported, and only reset with --reset-unpaid.
 * Run: npx ts-node -r tsconfig-paths/register prisma/migrate-membership.ts [--reset-unpaid]
 */
import { PrismaClient } from '@prisma/client';
import { loyaltyTierFor } from '../src/modules/membership/membership.plans';

const prisma = new PrismaClient();

async function main() {
    const customers = await prisma.customer.findMany({ select: { id: true, loyaltyPoints: true, membershipTier: true, membershipExpiresAt: true, loyaltyTier: true } });
    let loyaltyFixed = 0, tierReset = 0;
    const unpaid: string[] = [];
    for (const c of customers) {
        const data: any = {};
        const lt = loyaltyTierFor(c.loyaltyPoints ?? 0);
        if (c.loyaltyTier !== lt) data.loyaltyTier = lt;
        if (['SILVER', 'GOLD'].includes(c.membershipTier)) data.membershipTier = 'BASIC';
        if (['PREMIUM', 'VIP'].includes(c.membershipTier) && !c.membershipExpiresAt) {
            unpaid.push(c.id);
            if (process.argv.includes('--reset-unpaid')) data.membershipTier = 'BASIC';
        }
        if (Object.keys(data).length) {
            await prisma.customer.update({ where: { id: c.id }, data });
            if (data.loyaltyTier) loyaltyFixed++;
            if (data.membershipTier) tierReset++;
        }
    }
    console.log(JSON.stringify({ customers: customers.length, loyaltyTierUpdated: loyaltyFixed, membershipTierReset: tierReset, paidTierWithoutExpiry: unpaid.length }));
}

main().finally(() => prisma.$disconnect());
