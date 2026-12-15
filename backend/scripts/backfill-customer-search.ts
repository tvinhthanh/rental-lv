/**
 * One-off migration: fill Customer.searchTokens for existing rows (new rows get them on write).
 * Run after `prisma db push` has created the searchTokens index. Safe to re-run.
 *   npx ts-node --transpile-only scripts/backfill-customer-search.ts
 * Uses DATABASE_URL, so point it at the database you mean to migrate.
 */
import { PrismaClient } from '@prisma/client';
import { customerSearchTokens } from '../src/modules/customer/customer-search';

const BATCH = 2000;
const prisma = new PrismaClient();

async function main() {
    const started = Date.now();
    let lastId: string | undefined;
    let done = 0;
    for (;;) {
        const rows = await prisma.customer.findMany({
            where: lastId ? { id: { gt: lastId } } : undefined,
            orderBy: { id: 'asc' },
            take: BATCH,
            select: { id: true, fullName: true, phone: true, email: true },
        });
        if (!rows.length) break;
        await prisma.$runCommandRaw({
            update: 'Customer',
            ordered: false,
            updates: rows.map((r) => ({
                q: { _id: { $oid: r.id } },
                u: { $set: { searchTokens: customerSearchTokens(r) } },
            })),
        });
        done += rows.length;
        lastId = rows[rows.length - 1].id;
        if (done % 20000 === 0) console.log(`${done} customers…`);
        await new Promise((r) => setTimeout(r, 30)); // keep the machine responsive
    }
    console.log(`Backfilled ${done} customers in ${((Date.now() - started) / 1000).toFixed(1)} s`);
}

main().finally(() => prisma.$disconnect());
