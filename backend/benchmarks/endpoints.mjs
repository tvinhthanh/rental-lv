// Shared endpoint catalogue for bench.mjs and access-matrix.mjs.
// `access` mirrors the guards declared in the controllers today:
//   public  – no guard
//   auth    – JwtAuthGuard only (any logged-in role)
//   staff   – Roles('ADMIN', 'EMPLOYEE')
//   admin   – Roles('ADMIN')
// `sensitive: true` marks data that arguably should not be readable at the current access level
// (reported by access-matrix.mjs as a finding, not as a failure).

export const ROLES = {
  ADMIN: { email: 'admin@rental.com', password: 'admin123' },
  EMPLOYEE: { email: 'employee1@rental.com', password: 'admin123' },
  USER: { email: 'user1@rental.com', password: 'test123' },
  CUSTOMER: { email: 'customer1@rental.com', password: 'test123' },
};

// The app's RateLimitGuard (100 req/min) keys on the client-supplied X-Forwarded-For header.
// Sending a random value per request keeps the Redis counter work in the path but avoids 429s,
// so results measure the endpoint, not the limiter. (This also shows the limiter is bypassable.)
export function xff() {
  const b = () => Math.floor(Math.random() * 254) + 1;
  return { 'X-Forwarded-For': `10.${b()}.${b()}.${b()}` };
}

export async function login(base, role) {
  const creds = ROLES[role];
  if (!creds) throw new Error(`Unknown role ${role}. Use one of ${Object.keys(ROLES).join(', ')}`);
  const res = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...xff() },
    body: JSON.stringify(creds),
  });
  if (!res.ok) throw new Error(`Login as ${role} failed (${res.status}). Backend running and seeded? (see benchmarks/README.md)`);
  return (await res.json()).accessToken;
}

/** Pull the first array out of a response that may be [..] or {data:[..]} / {items:[..]} etc. */
function firstArray(body) {
  if (Array.isArray(body)) return body;
  if (body && typeof body === 'object') {
    for (const v of Object.values(body)) {
      if (Array.isArray(v)) return v;
      if (v && typeof v === 'object') {
        const inner = firstArray(v);
        if (inner.length) return inner;
      }
    }
  }
  return [];
}

async function firstOf(base, pathname, token, field = 'id') {
  try {
    const res = await fetch(base + pathname, { headers: { Authorization: `Bearer ${token}`, ...xff() } });
    if (!res.ok) return null;
    return firstArray(await res.json())[0]?.[field] ?? null;
  } catch {
    return null;
  }
}

/** Resolve ids for :param routes from live data (uses an admin token so every list is readable). */
export async function resolveIds(base, adminToken) {
  const f = (p, field) => firstOf(base, p, adminToken, field);
  return {
    branchId: await f('/branches'),
    vehicleId: await f('/vehicles'),
    vehicleSlug: await f('/vehicles', 'slug'),
    brandId: await f('/brands'),
    categoryId: await f('/vehicle-categories'),
    priceListId: await f('/price-lists'),
    userId: await f('/users'),
  };
}

export function buildEndpoints(ids) {
  const E = (name, path, access, opts = {}) => ({ name, method: 'GET', path, access, ...opts });
  return [
    // auth
    { name: 'auth.login', method: 'POST', path: '/auth/login', access: 'public', loginBody: true },
    E('auth.me', '/auth/me', 'auth'),
    // public catalogue
    E('vehicles.list', '/vehicles', 'public'),
    E('vehicles.byId', `/vehicles/${ids.vehicleId}`, 'public', { needs: 'vehicleId' }),
    E('vehicles.bySlug', `/vehicles/slug/${ids.vehicleSlug}`, 'public', { needs: 'vehicleSlug' }),
    E('vehicles.byBranch', `/vehicles/branch/${ids.branchId}`, 'public', { needs: 'branchId' }),
    E('branches.list', '/branches', 'public'),
    E('branches.byId', `/branches/${ids.branchId}`, 'public', { needs: 'branchId' }),
    E('brands.list', '/brands', 'public'),
    E('brands.byId', `/brands/${ids.brandId}`, 'public', { needs: 'brandId' }),
    E('vehicleCategories.list', '/vehicle-categories', 'public'),
    E('vehicleCategories.byId', `/vehicle-categories/${ids.categoryId}`, 'public', { needs: 'categoryId' }),
    E('priceLists.list', '/price-lists', 'public'),
    E('priceLists.byId', `/price-lists/${ids.priceListId}`, 'public', { needs: 'priceListId' }),
    E('promotions.list', '/promotions', 'public'),
    E('reviews.list', '/reviews', 'public'),
    E('pages.list', '/pages', 'public'),
    E('blog.posts', '/blog/posts?limit=3&status=PUBLISHED', 'public'),
    E('blog.categories', '/blog/categories', 'public'),
    E('settings.public', '/settings/public', 'public'),
    E('membership.plans', '/membership/plans', 'public'),
    E('vehicleDocuments.list', '/vehicle-documents', 'public'), // intentionally public: the car page shows them
    E('maintenance.list', '/maintenance', 'staff', { sensitive: true }),
    E('maintenance.byBranch', `/maintenance/branch/${ids.branchId}`, 'staff', { needs: 'branchId', sensitive: true }),
    E('depositDetails.list', '/deposit-details', 'staff', { sensitive: true }),
    E('deposit.byBranch', `/deposit/branch/${ids.branchId}`, 'staff', { needs: 'branchId', sensitive: true }),
    E('handover.byBranch', `/handover/branch/${ids.branchId}`, 'staff', { needs: 'branchId', sensitive: true }),
    E('returnReport.byBranch', `/return-report/branch/${ids.branchId}`, 'staff', { needs: 'branchId', sensitive: true }),
    E('auditLogs.list', '/audit-logs', 'admin', { sensitive: true }),
    // JWT only — any logged-in customer can read these
    E('customers.list', '/customers', 'staff', { sensitive: true }),
    E('employees.list', '/employees', 'staff', { sensitive: true }),
    E('bookings.list', '/bookings', 'auth'), // customers get only their own
    E('bookings.byBranch', `/bookings/branch/${ids.branchId}`, 'staff', { needs: 'branchId', sensitive: true }),
    E('contracts.byBranch', `/contracts/branch/${ids.branchId}`, 'staff', { needs: 'branchId', sensitive: true }),
    E('billing.invoices', '/billing/invoices', 'auth'), // customers get only their own
    E('billing.invoicesByBranch', `/billing/invoices/branch/${ids.branchId}`, 'staff', { needs: 'branchId', sensitive: true }),
    E('billing.surcharges', '/billing/surcharges', 'staff', { sensitive: true }),
    E('tenants.list', '/tenants', 'admin', { sensitive: true }),
    E('subscriptionPlans.list', '/subscription-plans', 'auth'),
    E('notifications.list', '/notifications', 'auth'),
    E('notifications.unreadCount', '/notifications/unread-count', 'auth'),
    E('chat.conversations', '/chat/conversations', 'staff'),
    E('chat.history', '/chat/history', 'auth'),
    E('membership.orders', '/membership/orders', 'auth'), // customers get only their own
    // staff
    E('customerSegments.list', '/customer-segments', 'staff'),
    E('loyaltyPrograms.list', '/loyalty-programs', 'staff'),
    E('loyaltyTransactions.list', '/loyalty-transactions', 'staff'),
    E('marketingCampaigns.list', '/marketing-campaigns', 'staff'),
    E('notificationTemplates.list', '/notification-templates', 'staff'),
    E('partners.list', '/partners', 'staff'),
    E('pricingRules.list', '/pricing-rules', 'staff'),
    // admin
    E('users.list', '/users', 'admin'),
    E('users.byId', `/users/${ids.userId}`, 'admin', { needs: 'userId' }),
    E('settings.list', '/settings', 'admin'),
  ];
}

/** Which roles the code's guards should let through. */
export function allowed(access, role) {
  if (access === 'public') return true;
  if (role === 'ANON') return false;
  if (access === 'auth') return true;
  if (access === 'staff') return role === 'ADMIN' || role === 'EMPLOYEE';
  if (access === 'admin') return role === 'ADMIN';
  return false;
}
