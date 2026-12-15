# Benchmarks

Read-only API tests and benchmarks for the backend. Plan and findings: [PLAN.md](PLAN.md).

## Prerequisites

- MongoDB replica set reachable via `DATABASE_URL` in `backend/.env`, Redis on `REDIS_URL`
- Backend running on `http://localhost:3001` (`pnpm --filter rental-backend dev`, or `build` + `prod` for real numbers)
- Seed data and test accounts (from `backend/`):

```powershell
npx ts-node check-and-seed.ts
npx ts-node benchmarks/seed-test-accounts.ts
```

Test logins per role are listed at the top of `seed-test-accounts.ts` (local dev only).

## Run

From `backend/`:

```powershell
node benchmarks/access-matrix.mjs
```

```powershell
node benchmarks/bench.mjs --role ADMIN --label before-refactor --concurrency 4 --duration 3 --warmup 0.5
```

Options for `bench.mjs`: `--role ADMIN|EMPLOYEE|USER|CUSTOMER`, `--label`, `--concurrency`, `--duration` (s per route),
`--warmup` (s), `--only vehicles,auth` (name prefixes), `--base http://localhost:3001/api`.

Results go to `benchmarks/results/<timestamp>_<label>_<ROLE>.json` and `.md`.

## Compare after a refactor

Run the same command with a new label on the same machine and settings, then:

```powershell
node benchmarks/compare.mjs benchmarks/results/<before>.json benchmarks/results/<after>.json --threshold 10 --out benchmarks/results/compare.md
```

It flags p95 latency up or RPS down by more than the threshold, and more errors, and exits 1 if anything regressed.

## Notes

- Only routes the role may call are benchmarked. Non-ADMIN roles write one `AuditLog` row per guarded request.
- `GET /vehicles/:id` and `/vehicles/slug/:slug` count a view in Redis (`vehicle-views:pending`), flushed to `Vehicle.viewCount` every 30s.
- On a laptop, unchanged routes can vary ~2× between runs. Treat small "REGRESSION" verdicts as noise unless repeated.
- The app's rate limiter (100 req/min) keys on `X-Forwarded-For`; the scripts send a random value per request to avoid 429s.
