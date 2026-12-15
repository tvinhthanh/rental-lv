// Creates one login per role for local API testing / benchmarking. Idempotent (upsert).
// Run: npx ts-node benchmarks/seed-test-accounts.ts   (from backend/, after check-and-seed.ts)
//
// Accounts (local dev only):
//   ADMIN     admin@rental.com      / admin123   (from check-and-seed.ts)
//   EMPLOYEE  employee1@rental.com  / admin123   (from check-and-seed.ts)
//   USER      user1@rental.com      / test123    (role used by /auth/register)
//   CUSTOMER  customer1@rental.com  / test123    (schema default role)
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

export const TEST_ACCOUNTS = [
  { role: 'USER', email: 'user1@rental.com', password: 'test123', name: 'Test User', phone: '0900000001' },
  { role: 'CUSTOMER', email: 'customer1@rental.com', password: 'test123', name: 'Test Customer', phone: '0900000002' },
];

const prisma = new PrismaClient();

async function main() {
  for (const a of TEST_ACCOUNTS) {
    const password = await bcrypt.hash(a.password, 10);
    const user = await prisma.user.upsert({
      where: { email: a.email },
      update: { name: a.name, password, role: a.role, isActive: true },
      create: { email: a.email, name: a.name, password, role: a.role, isActive: true },
    });
    await prisma.customer.upsert({
      where: { userId: user.id },
      update: { fullName: a.name, phone: a.phone, email: a.email },
      create: { userId: user.id, fullName: a.name, phone: a.phone, email: a.email },
    });
    console.log(`✅ ${a.role.padEnd(8)} ${a.email}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
