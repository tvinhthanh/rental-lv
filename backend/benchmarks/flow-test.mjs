#!/usr/bin/env node
/**
 * End-to-end checks for authorization, money maths and race conditions.
 * Creates real bookings on a far-future date window, so it is safe to re-run.
 *
 *   node benchmarks/flow-test.mjs [--base http://localhost:3001/api]
 *
 * Exits 1 if any check fails.
 */
import { login, xff } from './endpoints.mjs';

const base = process.argv.includes('--base') ? process.argv[process.argv.indexOf('--base') + 1] : 'http://localhost:3001/api';
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? ' PASS' : ' FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};

async function call(token, method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }), ...xff() },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { }
  return { status: res.status, data };
}

const [admin, emp, user, cust] = await Promise.all(['ADMIN', 'EMPLOYEE', 'USER', 'CUSTOMER'].map((r) => login(base, r)));

// ---------- identities ----------
const meCust = (await call(cust, 'GET', '/auth/me')).data;
const meUser = (await call(user, 'GET', '/auth/me')).data;
const userOf = (me) => me?.user ?? me;
check('auth/me hides password hash', !JSON.stringify(meCust).includes('"password"'));
const custProfile = (await call(cust, 'GET', `/customers/user/${userOf(meCust).id}`)).data;
const userProfile = (await call(user, 'GET', `/customers/user/${userOf(meUser).id}`)).data;
check('customer reads own profile', !!custProfile?.id);

// ---------- authorization ----------
check('customer cannot read another user profile', (await call(cust, 'GET', `/customers/user/${userOf(meUser).id}`)).status === 403);
check('customer cannot read another customer', (await call(cust, 'GET', `/customers/${userProfile.id}`)).status === 403);
check('customer cannot list customers', (await call(cust, 'GET', '/customers')).status === 403);
check('anonymous cannot create brand', (await call(null, 'POST', '/brands', { name: 'x' })).status === 401);
check('anonymous cannot create employee', (await call(null, 'POST', '/auth/create-employee', { email: 'x@x.com', password: 'x' })).status === 401);
check('employee cannot create employee', (await call(emp, 'POST', '/auth/create-employee', { email: 'x@x.com', password: 'x' })).status === 403);
check('anonymous cannot read audit logs', (await call(null, 'GET', '/audit-logs')).status === 401);
check('anonymous cannot refund deposit', (await call(null, 'POST', '/deposit/000000000000000000000000/refund', { amount: 1 })).status === 401);
check('customer cannot record a payment', (await call(cust, 'POST', '/billing/payments/cash', { invoiceId: '000000000000000000000000', amount: 1, method: 'CASH' })).status === 403);
check('customer cannot self-upgrade membership', (await call(cust, 'PATCH', `/customers/${custProfile.id}/membership`, { membershipTier: 'VIP' })).status === 403);
check('customer cannot change membership loyalty points', (await call(cust, 'PATCH', `/customers/${custProfile.id}/loyalty/1000000`)).status === 403);

// licence needed to book
for (const [tok, prof] of [[cust, custProfile], [user, userProfile]]) {
  const r = await call(tok, 'PUT', `/customers/${prof.id}`, { driverLicenseNo: 'TEST123456', driverLicenseExpiry: '2035-01-01' });
  check('customer updates own profile', r.status === 200, String(r.status));
}

// ---------- pick a rentable vehicle & far-future window ----------
const vehicles = (await call(admin, 'GET', '/vehicles?limit=50')).data;
const list = vehicles?.items ?? vehicles?.data ?? vehicles;
const day = 86400000;
const offset = 3650 + Math.floor(Math.random() * 3000); // ~10-18 years out
const start = new Date(Date.now() + offset * day); start.setUTCHours(9, 0, 0, 0);
const end = new Date(start.getTime() + 3 * day);
let vehicle = null, branchId = null;
for (const v of list) {
  const probe = await call(cust, 'POST', '/bookings', {
    customerId: userProfile.id, // must be ignored → own customer
    vehicleId: v.id, branchId: v.branchId, pickupDate: start.toISOString(), returnDate: end.toISOString(),
    discountAmount: 999999999, // must be ignored for customers
  });
  if (probe.status === 201 || probe.status === 200) { vehicle = v; branchId = v.branchId; var b1 = probe.data; break; }
}
check('customer can book a vehicle', !!vehicle);
if (!vehicle) process.exit(1);

check('booking forced to own customer', b1.customerId === custProfile.id);
check('client discount ignored', b1.discountAmount === 0 && b1.totalAmount === b1.baseAmount, `discount=${b1.discountAmount}`);
check('price = 3 days × daily rate', b1.baseAmount > 0 && b1.baseAmount % 3 === 0, `base=${b1.baseAmount}`);
check('other customer cannot read booking', (await call(user, 'GET', `/bookings/${b1.id}`)).status === 403);
const ownList = (await call(cust, 'GET', '/bookings?limit=100')).data;
check('customer booking list only own', (ownList.items ?? []).every((b) => b.customerId === custProfile.id));

// back-to-back booking (pickup == previous return) is allowed
const b2 = await call(user, 'POST', '/bookings', { vehicleId: vehicle.id, branchId, pickupDate: end.toISOString(), returnDate: new Date(end.getTime() + day).toISOString() });
check('back-to-back booking allowed', b2.status === 201, String(b2.status));
if (b2.status === 201) await call(user, 'PATCH', `/bookings/${b2.data.id}/cancel`, { reason: 'test' });

// concurrent overlapping bookings: exactly one wins
const s2 = new Date(end.getTime() + 10 * day), e2 = new Date(s2.getTime() + 2 * day);
const race = await Promise.all([user, cust, user, cust].map((t) => call(t, 'POST', '/bookings', { vehicleId: vehicle.id, branchId, pickupDate: s2.toISOString(), returnDate: e2.toISOString() })));
const winners = race.filter((r) => r.status === 201);
check('concurrent overlapping bookings → exactly 1 created', winners.length === 1, race.map((r) => r.status).join(','));
for (const w of winners) {
  const owner = w.data.customerId === custProfile.id ? cust : user;
  const c = await call(owner, 'PATCH', `/bookings/${w.data.id}/cancel`, { reason: 'test' });
  check('customer cancels own pending booking', c.status === 200 && c.data?.status === 'CANCELLED', String(c.status));
}

// invalid status jump
check('PENDING → COMPLETED rejected', (await call(emp, 'PATCH', `/bookings/${b1.id}/status`, { status: 'COMPLETED' })).status === 400);

// ---------- contract → deposit → handover ----------
const contract = await call(emp, 'POST', '/contracts', { bookingId: b1.id, totalAmount: 1 });
check('contract created', contract.status === 201, String(contract.status));
check('contract total from booking', contract.data?.totalAmount === b1.totalAmount);
check('duplicate contract → 4xx (not 500)', [400, 409].includes((await call(emp, 'POST', '/contracts', { bookingId: b1.id })).status));
check('customer cannot cancel contracted booking', (await call(cust, 'PATCH', `/bookings/${b1.id}/cancel`, {})).status === 400);

const DEP = 2_000_000;
const dep = await call(emp, 'POST', '/deposit', { bookingId: b1.id, customerId: userProfile.id, totalAmount: DEP, paymentMethod: 'CASH' });
check('deposit created for booking customer', dep.status === 201 && dep.data.customerId === custProfile.id, String(dep.status));
check('negative refund rejected', (await call(emp, 'POST', `/deposit/${dep.data.id}/refund`, { amount: -5 })).status === 400);

const refunds = await Promise.all([1, 2, 3].map(() => call(emp, 'POST', `/deposit/${dep.data.id}/refund`, { amount: 1_500_000 })));
const okRefunds = refunds.filter((r) => r.status === 201).length;
check('concurrent refunds cannot exceed deposit', okRefunds === 1, refunds.map((r) => r.status).join(','));

const ho = await call(emp, 'POST', '/handover', { bookingId: b1.id, odoStart: 1000, fuelLevelStart: 80 });
check('handover → ONGOING', ho.status === 201, String(ho.status));

// ---------- return report & invoice ----------
const rr = { bookingId: b1.id, odoEnd: 1500, fuelLevelEnd: 50, fuelSurchargeAmount: 200_000, extraCharge: 100_000 };
check('return report', (await call(emp, 'POST', '/return-report', rr)).status === 201);
check('return report re-submitted', (await call(emp, 'POST', '/return-report', rr)).status === 201);

const invs = (await call(cust, 'GET', '/billing/invoices?limit=100')).data.items;
const inv = invs.find((i) => i.bookingId === b1.id);
check('customer sees own invoice', !!inv);
check('customer sees only own invoices', invs.every((i) => i.customerId === custProfile.id));
check('other customer cannot read invoice', (await call(user, 'GET', `/billing/invoices/${inv.id}`)).status === 403);

const sur = inv.surcharges.filter((s) => s.status === 'ACTIVE');
check('re-submit does not duplicate surcharges', sur.length === 2, `count=${sur.length}`);
check('subtotal = booking base, discount counted once', inv.subtotal === b1.baseAmount && inv.discountTotal === b1.discountAmount);
const remainingDeposit = DEP - 1_500_000;
const due = inv.subtotal - inv.discountTotal + 300_000;
check('deposit applied = what is left of it', inv.depositApplied === Math.min(remainingDeposit, due), `applied=${inv.depositApplied}`);
check('total = subtotal − discount + surcharges − deposit', inv.totalAmount === due - inv.depositApplied, `total=${inv.totalAmount}`);
const depAfter = (await call(emp, 'GET', `/deposit/${b1.id}`)).data;
check('deposit ledger: used + refunded ≤ total', depAfter.usedAmount + depAfter.refundedAmount <= depAfter.totalAmount && depAfter.usedAmount === inv.depositApplied);

// ---------- payments ----------
check('overpayment rejected', (await call(emp, 'POST', '/billing/payments/cash', { invoiceId: inv.id, amount: inv.totalAmount + 1, method: 'CASH' })).status === 400);
check('zero payment rejected', (await call(emp, 'POST', '/billing/payments/cash', { invoiceId: inv.id, amount: 0, method: 'CASH' })).status === 400);
const half = Math.floor(inv.totalAmount / 2);
await call(emp, 'POST', '/billing/payments/cash', { invoiceId: inv.id, amount: half, method: 'CASH' });
check('partial payment → PARTIAL', (await call(cust, 'GET', `/billing/invoices/${inv.id}`)).data.status === 'PARTIAL');
const pays = await Promise.all([1, 2].map(() => call(emp, 'POST', '/billing/payments/cash', { invoiceId: inv.id, amount: inv.totalAmount - half, method: 'CASH' })));
check('concurrent final payments: only one accepted', pays.filter((p) => p.status === 201).length === 1, pays.map((p) => p.status).join(','));
const paid = (await call(cust, 'GET', `/billing/invoices/${inv.id}`)).data;
check('invoice PAID', paid.status === 'PAID');
check('booking COMPLETED after return + payment', (await call(cust, 'GET', `/bookings/${b1.id}`)).data.status === 'COMPLETED');

console.log(`\n${failed ? failed + ' check(s) failed' : 'all checks passed'}`);
process.exit(failed ? 1 : 0);
