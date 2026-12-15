#!/usr/bin/env node
/**
 * Membership purchase checks: server pricing, counter (cash) payment, activation, extension,
 * concurrency, booking discount, cancellation and the loyalty/plan split.
 * Leaves the test customer on BASIC at the end.
 *
 *   node benchmarks/membership-test.mjs [--base http://localhost:3001/api]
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
const months = (a, b) => Math.round((new Date(b) - new Date(a)) / (30.44 * 86400000));

const [emp, cust, user] = await Promise.all(['EMPLOYEE', 'CUSTOMER', 'USER'].map((r) => login(base, r)));
const me0 = (await call(cust, 'GET', '/auth/me')).data;
const custProfile = (await call(cust, 'GET', `/customers/user/${(me0.user ?? me0).id}`)).data;

// clean start
await call(emp, 'PATCH', `/customers/${custProfile.id}/membership`, { membershipTier: 'BASIC' });
for (const o of (await call(cust, 'GET', '/membership/orders?status=PENDING')).data?.items ?? []) await call(cust, 'POST', `/membership/orders/${o.id}/cancel`);

const plans = await call(null, 'GET', '/membership/plans');
check('plans are public', plans.status === 200 && plans.data.plans.length === 2);
const premium = plans.data.plans.find((p) => p.tier === 'PREMIUM');

check('customer cannot self-upgrade without paying', (await call(cust, 'PATCH', `/customers/${custProfile.id}/membership`, { membershipTier: 'VIP' })).status === 403);
check('invalid period rejected', (await call(cust, 'POST', '/membership/checkout', { tier: 'PREMIUM', months: 2, method: 'CASH' })).status === 400);

const stripe = await call(cust, 'POST', '/membership/checkout', { tier: 'PREMIUM', months: 1, method: 'STRIPE' });
check('card checkout: clear error while Stripe is not configured (or intent created)', stripe.status === 400 || !!stripe.data?.clientSecret, String(stripe.status));

const o1 = await call(cust, 'POST', '/membership/checkout', { tier: 'PREMIUM', months: 1, method: 'CASH', customerId: 'ignored', amount: 1 });
check('cash order PENDING at server price (client amount ignored)', o1.status === 201 && o1.data.order.status === 'PENDING' && o1.data.order.amount === premium.monthlyPrice, `${o1.status} ${o1.data?.order?.amount}`);
check('order belongs to the caller', o1.data.order.customerId === custProfile.id);
check('second open cash order rejected', (await call(cust, 'POST', '/membership/checkout', { tier: 'VIP', months: 1, method: 'CASH' })).status === 400);
check('customer cannot confirm own payment', (await call(cust, 'POST', `/membership/orders/${o1.data.order.id}/confirm`)).status === 403);
check('other customer cannot cancel it', (await call(user, 'POST', `/membership/orders/${o1.data.order.id}/cancel`)).status === 403);
check('plan not active before payment', (await call(cust, 'GET', '/membership/me')).data.active === false);

const c1 = await call(emp, 'POST', `/membership/orders/${o1.data.order.id}/confirm`);
check('staff confirms counter payment', c1.status === 201 && c1.data.status === 'PAID', String(c1.status));
let me = (await call(cust, 'GET', '/membership/me')).data;
check('plan active after payment', me.active && me.tier === 'PREMIUM' && me.discountPercent === 10);
check('1 month validity', months(new Date(), me.expiresAt) === 1, me.expiresAt);
const firstExpiry = me.expiresAt;
check('confirming twice is rejected', (await call(emp, 'POST', `/membership/orders/${o1.data.order.id}/confirm`)).status === 400);

// renewal extends from the current expiry; concurrent confirmations activate once
const o2 = await call(cust, 'POST', '/membership/checkout', { tier: 'PREMIUM', months: 3, method: 'CASH' });
const race = await Promise.all([1, 2, 3].map(() => call(emp, 'POST', `/membership/orders/${o2.data.order.id}/confirm`)));
check('concurrent confirmations: one succeeds', race.filter((r) => r.status === 201).length === 1, race.map((r) => r.status).join(','));
me = (await call(cust, 'GET', '/membership/me')).data;
check('renewal appended to current period (1 + 3 months)', months(firstExpiry, me.expiresAt) === 3, `${firstExpiry} → ${me.expiresAt}`);

// booking discount from the active plan
await call(cust, 'PUT', `/customers/${custProfile.id}`, { driverLicenseNo: 'TEST123456', driverLicenseExpiry: '2035-01-01' });
const vehicles = (await call(null, 'GET', '/vehicles?limit=50')).data;
const list = vehicles.items ?? vehicles.data ?? vehicles;
const start = new Date(Date.now() + (5000 + Math.floor(Math.random() * 2000)) * 86400000);
let booking = null;
for (const v of list) {
  const r = await call(cust, 'POST', '/bookings', { vehicleId: v.id, branchId: v.branchId, pickupDate: start.toISOString(), returnDate: new Date(start.getTime() + 2 * 86400000).toISOString() });
  if (r.status === 201) { booking = r.data; break; }
}
check('member booking gets 10% off', booking && booking.discountAmount === Math.round(booking.baseAmount * 0.1) && booking.totalAmount === booking.baseAmount - booking.discountAmount, booking ? `${booking.baseAmount} − ${booking.discountAmount}` : 'no booking');
if (booking) await call(cust, 'PATCH', `/bookings/${booking.id}/cancel`, { reason: 'test' });

// cannot buy a lower plan while a higher one runs; cancel works
const o3 = await call(cust, 'POST', '/membership/checkout', { tier: 'VIP', months: 1, method: 'CASH' });
check('upgrade order to VIP allowed', o3.status === 201);
const cancel = await call(cust, 'POST', `/membership/orders/${o3.data.order.id}/cancel`);
check('customer cancels own pending order', cancel.status === 201);
check('cancelled order cannot be confirmed', (await call(emp, 'POST', `/membership/orders/${o3.data.order.id}/confirm`)).status === 400);
const custOrders = (await call(cust, 'GET', '/membership/orders')).data.items;
check('customer lists only own orders', custOrders.every((o) => o.customerId === custProfile.id));

// loyalty points change the loyalty tier only
const lt = await call(emp, 'PATCH', `/customers/${custProfile.id}/loyalty/0`);
check('loyalty update keeps the paid plan', lt.status === 200 && lt.data.membershipTier === 'PREMIUM', lt.data?.membershipTier);

// staff override back to BASIC (cleanup)
const reset = await call(emp, 'PATCH', `/customers/${custProfile.id}/membership`, { membershipTier: 'BASIC' });
check('staff override to BASIC', reset.status === 200 && (await call(cust, 'GET', '/membership/me')).data.active === false);

console.log(`\n${failed ? failed + ' check(s) failed' : 'all checks passed'}`);
process.exit(failed ? 1 : 0);
