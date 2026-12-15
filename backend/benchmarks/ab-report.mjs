#!/usr/bin/env node
/**
 * Summarises an interleaved A/B run (see README): for each role, averages the passes of
 * "ab-original-p*" and "ab-current-p*" and reports p50/p95/RPS per endpoint, with the
 * pass-to-pass spread of the original as a noise reference.
 *
 *   node benchmarks/ab-report.mjs [--out benchmarks/results/ab_report.md]
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(import.meta.dirname, 'results');
const outIdx = process.argv.indexOf('--out');
const out = outIdx > 0 ? process.argv[outIdx + 1] : join(dir, 'ab_report.md');

const load = (label, role) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(`_${role}.json`) && f.includes(`_${label}-p`))
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));

const field = (r, k) => r?.[k] ?? r?.latencyMs?.[k];
const resultsOf = (run) => run.results ?? run.endpoints ?? [];
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const fmt = (n, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : '—');
const pct = (a, b) => (Number.isFinite(a) && Number.isFinite(b) && a > 0 ? `${b >= a ? '+' : ''}${(((b - a) / a) * 100).toFixed(0)}%` : '—');

let md = `# A/B: original code (git HEAD) vs current working tree\n\nSame machine, same database, runs interleaved (original → current, twice per role), concurrency 4.\n"noise" = how much the two passes of the *original* differ from each other; changes smaller than that are not meaningful.\n`;

for (const role of ['ADMIN', 'EMPLOYEE', 'USER', 'CUSTOMER']) {
  const A = load('ab-original', role), B = load('ab-current', role);
  if (!A.length || !B.length) continue;
  const names = [...new Set(resultsOf(A[0]).map((r) => r.name))];
  const pick = (runs, name, k) => avg(runs.map((run) => field(resultsOf(run).find((r) => r.name === name), k)).filter(Number.isFinite));
  const rows = [];
  let faster = 0, slower = 0;
  for (const name of names) {
    const a50 = pick(A, name, 'p50'), b50 = pick(B, name, 'p50');
    const a95 = pick(A, name, 'p95'), b95 = pick(B, name, 'p95');
    const aR = pick(A, name, 'rps'), bR = pick(B, name, 'rps');
    const passes = A.map((run) => field(resultsOf(run).find((r) => r.name === name), 'p50')).filter(Number.isFinite);
    const noise = passes.length > 1 ? Math.abs(passes[0] - passes[1]) / Math.min(...passes) : 0;
    const change = (b50 - a50) / a50;
    const threshold = Math.max(0.15, noise);
    const verdict = !Number.isFinite(change) ? '' : change < -threshold ? 'faster' : change > threshold ? 'SLOWER' : '≈';
    if (verdict === 'faster') faster++;
    if (verdict === 'SLOWER') slower++;
    const errA = avg(A.map((run) => field(resultsOf(run).find((r) => r.name === name), 'errors') ?? 0));
    const errB = avg(B.map((run) => field(resultsOf(run).find((r) => r.name === name), 'errors') ?? 0));
    rows.push(`| ${name} | ${fmt(a50)} → ${fmt(b50)} | ${pct(a50, b50)} | ${fmt(a95)} → ${fmt(b95)} | ${fmt(aR, 0)} → ${fmt(bR, 0)} | ${(noise * 100).toFixed(0)}% | ${errA || errB ? `${fmt(errA, 0)} → ${fmt(errB, 0)}` : ''} | ${verdict} |`);
  }
  md += `\n## ${role}  (${faster} faster, ${slower} slower, ${names.length - faster - slower} within noise)\n\n| Endpoint | p50 ms | Δp50 | p95 ms | RPS | noise | errors | verdict |\n|---|---|---:|---|---|---:|---|---|\n${rows.join('\n')}\n`;
}

writeFileSync(out, md);
console.log(`Saved ${out}`);
