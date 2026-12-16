// Query latency against a large dataset (see seed-1m.js). Sequential and light on purpose.
//   node benchmarks/load/query-bench.mjs --base http://localhost:3002/api --label no-index --runs 5
// Writes benchmarks/load/results/<label>.json and prints a table.
import { writeFileSync, mkdirSync } from 'node:fs';
import { login, xff } from '../endpoints.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const base = arg('base', 'http://localhost:3002/api');
const label = arg('label', 'run');
const runs = Number(arg('runs', 5));
const heavyRuns = Number(arg('heavy-runs', 1));
const TIMEOUT = 120_000;

const token = await login(base, 'ADMIN');
const H = { Authorization: `Bearer ${token}` };

async function get(path) {
  const t = performance.now();
  const res = await fetch(base + path, { headers: { ...H, ...xff() }, signal: AbortSignal.timeout(TIMEOUT) });
  const body = await res.text();
  return { ms: performance.now() - t, status: res.status, bytes: body.length, body };
}

// Ids from the generated data, so filters hit real fan-out. The newest booking belongs to an active car
// and usually to a repeat customer (seed-1m.js picks customers with a power law).
const first = async (p) => JSON.parse((await get(p)).body);
const total = (await first('/bookings?limit=1')).total ?? 0;
if (total < 100000) throw new Error('Too few bookings. Run seed-1m.js against this backend\'s database first.');
const someBooking = (await first('/bookings?limit=1&status=COMPLETED')).items?.[0];
const { customerId, vehicleId, branchId, bookingCode } = someBooking;
const codePrefix = bookingCode.slice(0, 7); // e.g. BKG-3F2

const scenarios = [
  ['bookings.page1', '/bookings?limit=20'],
  ['bookings.page2500 (deep skip)', '/bookings?limit=20&page=2500'],
  ['bookings.status=PENDING', '/bookings?limit=20&status=PENDING'],
  ['bookings.search code', `/bookings?limit=20&search=${codePrefix}`],
  ['bookings.byCustomer', `/bookings?limit=20&customerId=${customerId}`],
  ['bookings.byVehicle', `/bookings?limit=20&vehicleId=${vehicleId}`],
  ['bookings.byBranch filter', `/bookings?limit=20&branchId=${branchId}`],
  ['bookings.dashboard (limit 100)', '/bookings?limit=100'],
  ['bookings.availability (car)', `/bookings/cars/${vehicleId}`],
  ['customers.page1', '/customers?limit=20'],
  ['customers.search name', '/customers?limit=20&search=Minh%20Nam'],
  ['customers.search phone', '/customers?limit=20&search=0987654'],
  ['customers.search "nguyen"', '/customers?limit=20&search=nguyen'],
  ['customers.search "Trần Linh"', '/customers?limit=20&search=Tr%E1%BA%A7n%20Linh'],
  ['customers.search phone prefix', '/customers?limit=20&search=0912'],
  ['customers.search email', '/customers?limit=20&search=linh.nguyen'],
  // First call computes (max), the rest come from the 60 s Redis cache (p50).
  ['dashboard.stats', '/dashboard/stats'],
  ['vehicles.list', '/vehicles?limit=20'],
  ['users.list', '/users?limit=20'],
  // Unpaginated: returns every booking of the branch with relations.
  ['bookings.branch/:id (no paging)', `/bookings/branch/${branchId}`, { heavy: true }],
];

const pct = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
const results = [];
for (const [name, path, opts = {}] of scenarios) {
  const n = opts.heavy ? heavyRuns : runs;
  const times = [];
  let status = 0, bytes = 0, error = null;
  for (let i = 0; i < n; i++) {
    try {
      const r = await get(path);
      times.push(r.ms); status = r.status; bytes = r.bytes;
    } catch (e) { error = e.name === 'TimeoutError' ? `timeout ${TIMEOUT / 1000}s` : e.message; break; }
    await new Promise((r) => setTimeout(r, 150));
  }
  times.sort((a, b) => a - b);
  const row = {
    name, path, status, kb: Math.round(bytes / 1024), n: times.length,
    p50: times.length ? Math.round(pct(times, 0.5)) : null,
    max: times.length ? Math.round(times[times.length - 1]) : null, error,
  };
  results.push(row);
  console.log(`${name.padEnd(34)} ${String(row.status).padEnd(4)} p50 ${String(row.p50 ?? '-').padStart(6)} ms  max ${String(row.max ?? '-').padStart(6)} ms  ${String(row.kb).padStart(7)} KB${error ? '  ' + error : ''}`);
}

mkdirSync('benchmarks/load/results', { recursive: true });
writeFileSync(`benchmarks/load/results/${label}.json`, JSON.stringify({ label, base, runs, at: new Date().toISOString(), results }, null, 2));
console.log(`saved benchmarks/load/results/${label}.json`);
