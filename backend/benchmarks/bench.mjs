#!/usr/bin/env node
// API benchmark for the rental backend.
// Read-only: hits GET routes (plus POST /auth/login) so runs are repeatable and the DB is not mutated.
// Runs as one role (--role ADMIN|EMPLOYEE|USER|CUSTOMER, default ADMIN) and only hits the routes that role may call.
// Note: the audit interceptor writes one AuditLog row per guarded request for non-ADMIN roles.
//
// Usage:
//   node benchmarks/bench.mjs [--role ADMIN] [--label before-refactor] [--duration 5] [--warmup 1]
//                             [--concurrency 10] [--base http://localhost:3001/api] [--only vehicles,branches]

import { writeFileSync, mkdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROLES, login, resolveIds, buildEndpoints, allowed, xff } from './endpoints.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) out[key] = true;
      else { out[key] = next; i++; }
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const BASE = (args.base || process.env.BENCH_BASE || 'http://localhost:3001/api').replace(/\/$/, '');
const DURATION_S = Number(args.duration ?? 5);
const WARMUP_S = Number(args.warmup ?? 1);
const CONCURRENCY = Number(args.concurrency ?? 10);
const ROLE = String(args.role || 'ADMIN').toUpperCase();
const LABEL = String(args.label || 'run');
const ONLY = args.only ? String(args.only).split(',').map((s) => s.trim()) : null;

// ---------- helpers ----------
function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

// ---------- load generator ----------
async function runLoad(ep, token, seconds) {
  const latencies = [];
  const statuses = {};
  let errors = 0;
  let bytes = 0;
  const headers = { ...(ep.auth ? { Authorization: `Bearer ${token}` } : {}), ...(ep.body ? { 'Content-Type': 'application/json' } : {}) };
  const init = { method: ep.method, headers, body: ep.body ? JSON.stringify(ep.body) : undefined };
  const url = BASE + ep.path;
  const deadline = performance.now() + seconds * 1000;

  async function worker() {
    while (performance.now() < deadline) {
      const t0 = performance.now();
      try {
        const res = await fetch(url, { ...init, headers: { ...headers, ...xff() } });
        const buf = await res.arrayBuffer();
        const dt = performance.now() - t0;
        latencies.push(dt);
        bytes += buf.byteLength;
        statuses[res.status] = (statuses[res.status] || 0) + 1;
        if (res.status >= 400) errors++;
      } catch {
        errors++;
        statuses.network = (statuses.network || 0) + 1;
      }
    }
  }

  const start = performance.now();
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  const elapsed = (performance.now() - start) / 1000;
  latencies.sort((a, b) => a - b);
  const sum = latencies.reduce((a, b) => a + b, 0);
  return {
    requests: latencies.length,
    errors,
    statuses,
    rps: round(latencies.length / elapsed, 1),
    latencyMs: {
      min: round(latencies[0] ?? 0),
      mean: round(latencies.length ? sum / latencies.length : 0),
      p50: round(percentile(latencies, 50)),
      p90: round(percentile(latencies, 90)),
      p95: round(percentile(latencies, 95)),
      p99: round(percentile(latencies, 99)),
      max: round(latencies[latencies.length - 1] ?? 0),
    },
    avgResponseBytes: latencies.length ? Math.round(bytes / latencies.length) : 0,
  };
}

// ---------- main ----------
async function main() {
  const adminToken = await login(BASE, 'ADMIN');
  const token = ROLE === 'ADMIN' ? adminToken : await login(BASE, ROLE);
  const ids = await resolveIds(BASE, adminToken);

  // Only routes this role is allowed to call, so every result is a real success path.
  const endpoints = buildEndpoints(ids)
    .filter((ep) => allowed(ep.access, ROLE))
    .map((ep) => ({
      ...ep,
      auth: true,
      body: ep.loginBody ? ROLES[ROLE] : undefined,
    }));

  const selected = endpoints.filter((ep) => !ONLY || ONLY.some((o) => ep.name.startsWith(o)));

  let gitCommit = null;
  let gitDirty = null;
  try {
    gitCommit = execSync('git rev-parse --short HEAD', { cwd: __dirname }).toString().trim();
    gitDirty = execSync('git status --porcelain -- .', { cwd: path.join(__dirname, '..') }).toString().trim().length > 0;
  } catch { /* not a git checkout */ }

  console.log(`Benchmark "${LABEL}" as ${ROLE} → ${BASE}`);
  console.log(`concurrency=${CONCURRENCY} duration=${DURATION_S}s warmup=${WARMUP_S}s endpoints=${selected.length}\n`);

  const results = [];
  for (const ep of selected) {
    if (ep.needs && !ids[ep.needs]) {
      console.log(`- ${ep.name.padEnd(30)} SKIPPED (no ${ep.needs} in data)`);
      results.push({ name: ep.name, method: ep.method, path: ep.path, skipped: `no ${ep.needs}` });
      continue;
    }
    if (WARMUP_S > 0) await runLoad(ep, token, WARMUP_S);
    const r = await runLoad(ep, token, DURATION_S);
    results.push({ name: ep.name, method: ep.method, path: ep.path, auth: ep.auth, ...r });
    const codes = Object.entries(r.statuses).map(([k, v]) => `${k}×${v}`).join(' ');
    console.log(
      `- ${ep.name.padEnd(30)} rps=${String(r.rps).padStart(7)}  p50=${String(r.latencyMs.p50).padStart(7)}ms  p95=${String(r.latencyMs.p95).padStart(7)}ms  p99=${String(r.latencyMs.p99).padStart(7)}ms  ${codes}`,
    );
  }

  const report = {
    label: LABEL,
    role: ROLE,
    timestamp: new Date().toISOString(),
    base: BASE,
    config: { concurrency: CONCURRENCY, durationSec: DURATION_S, warmupSec: WARMUP_S },
    git: { commit: gitCommit, backendDirty: gitDirty },
    machine: {
      node: process.version,
      platform: `${os.platform()} ${os.release()}`,
      cpu: os.cpus()[0]?.model,
      cores: os.cpus().length,
      memGB: round(os.totalmem() / 1024 ** 3, 1),
    },
    resolvedIds: ids,
    results,
  };

  const outDir = path.join(__dirname, 'results');
  mkdirSync(outDir, { recursive: true });
  const stamp = report.timestamp.replace(/[:.]/g, '-').slice(0, 19);
  const base = `${stamp}_${LABEL.replace(/[^\w.-]+/g, '-')}_${ROLE}`;
  writeFileSync(path.join(outDir, `${base}.json`), JSON.stringify(report, null, 2));
  writeFileSync(path.join(outDir, `${base}.md`), toMarkdown(report));
  console.log(`\nSaved: benchmarks/results/${base}.json (+ .md)`);
}

function toMarkdown(r) {
  const lines = [
    `# API benchmark — ${r.label} (${r.role})`,
    '',
    `- Time: ${r.timestamp}`,
    `- Target: ${r.base}`,
    `- Git: ${r.git.commit ?? 'n/a'}${r.git.backendDirty ? ' (backend has uncommitted changes)' : ''}`,
    `- Load: ${r.config.concurrency} concurrent connections, ${r.config.durationSec}s per endpoint (+${r.config.warmupSec}s warmup)`,
    `- Machine: ${r.machine.cpu} (${r.machine.cores} threads, ${r.machine.memGB} GB), Node ${r.machine.node}, ${r.machine.platform}`,
    '',
    '| Endpoint | Method | Path | RPS | p50 ms | p95 ms | p99 ms | max ms | Errors | Avg bytes |',
    '|---|---|---|---:|---:|---:|---:|---:|---:|---:|',
  ];
  for (const x of r.results) {
    if (x.skipped) {
      lines.push(`| ${x.name} | ${x.method} | \`${x.path}\` | — | — | — | — | — | skipped: ${x.skipped} | — |`);
      continue;
    }
    const errs = x.errors ? `${x.errors} (${Object.entries(x.statuses).filter(([k]) => k === 'network' || Number(k) >= 400).map(([k, v]) => `${k}×${v}`).join(', ')})` : '0';
    lines.push(`| ${x.name} | ${x.method} | \`${x.path}\` | ${x.rps} | ${x.latencyMs.p50} | ${x.latencyMs.p95} | ${x.latencyMs.p99} | ${x.latencyMs.max} | ${errs} | ${x.avgResponseBytes} |`);
  }
  return lines.join('\n') + '\n';
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
