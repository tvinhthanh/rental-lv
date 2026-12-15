#!/usr/bin/env node
// Compare two benchmark result files.
// Usage: node benchmarks/compare.mjs <before.json> <after.json> [--threshold 10] [--out report.md]
// Exit code 1 when any endpoint regresses by more than the threshold (p95 latency or RPS), so it can gate CI.

import { readFileSync, writeFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const files = argv.filter((a, i) => !a.startsWith('--') && !(argv[i - 1] || '').startsWith('--'));
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
if (files.length !== 2) {
  console.error('Usage: node benchmarks/compare.mjs <before.json> <after.json> [--threshold 10] [--out report.md]');
  process.exit(2);
}
const THRESHOLD = Number(opt('threshold', 10));
const [before, after] = files.map((f) => JSON.parse(readFileSync(f, 'utf8')));

const pct = (a, b) => (a === 0 ? (b === 0 ? 0 : Infinity) : ((b - a) / a) * 100);
const fmtPct = (p) => (p === Infinity ? '+∞' : `${p >= 0 ? '+' : ''}${p.toFixed(1)}%`);

const byName = (r) => Object.fromEntries(r.results.map((x) => [x.name, x]));
const A = byName(before);
const B = byName(after);
const names = [...new Set([...Object.keys(A), ...Object.keys(B)])];

const rows = [];
let regressions = 0;
let improvements = 0;
for (const n of names) {
  const a = A[n];
  const b = B[n];
  if (!a || !b || a.skipped || b.skipped) {
    rows.push({ n, note: !a ? 'new endpoint' : !b ? 'removed' : 'skipped' });
    continue;
  }
  const dP50 = pct(a.latencyMs.p50, b.latencyMs.p50);
  const dP95 = pct(a.latencyMs.p95, b.latencyMs.p95);
  const dRps = pct(a.rps, b.rps);
  let verdict = '≈';
  // latency up or throughput down beyond the threshold = regression
  if (dP95 > THRESHOLD || dRps < -THRESHOLD) { verdict = 'REGRESSION'; regressions++; }
  else if (dP95 < -THRESHOLD || dRps > THRESHOLD) { verdict = 'faster'; improvements++; }
  const errChange = a.errors !== b.errors ? `${a.errors}→${b.errors}` : '';
  if (b.errors > a.errors && verdict !== 'REGRESSION') { verdict = 'MORE ERRORS'; regressions++; }
  rows.push({ n, a, b, dP50, dP95, dRps, verdict, errChange });
}

const md = [
  `# Benchmark comparison`,
  '',
  `- Before: **${before.label}** — ${before.timestamp} (git ${before.git?.commit ?? 'n/a'})`,
  `- After: **${after.label}** — ${after.timestamp} (git ${after.git?.commit ?? 'n/a'})`,
  `- Threshold: ±${THRESHOLD}% on p95 latency / RPS`,
  `- Summary: ${regressions} regression(s), ${improvements} improvement(s), ${rows.length - regressions - improvements} unchanged/other`,
];
if (JSON.stringify(before.config) !== JSON.stringify(after.config)) md.push(`- ⚠ Load config differs: ${JSON.stringify(before.config)} vs ${JSON.stringify(after.config)}`);
if (before.machine?.cpu !== after.machine?.cpu) md.push(`- ⚠ Different machine: ${before.machine?.cpu} vs ${after.machine?.cpu}`);
md.push('', '| Endpoint | p50 ms (before→after) | Δp50 | p95 ms (before→after) | Δp95 | RPS (before→after) | ΔRPS | Errors | Verdict |', '|---|---|---:|---|---:|---|---:|---|---|');
for (const r of rows) {
  if (r.note) { md.push(`| ${r.n} | | | | | | | | ${r.note} |`); continue; }
  md.push(`| ${r.n} | ${r.a.latencyMs.p50}→${r.b.latencyMs.p50} | ${fmtPct(r.dP50)} | ${r.a.latencyMs.p95}→${r.b.latencyMs.p95} | ${fmtPct(r.dP95)} | ${r.a.rps}→${r.b.rps} | ${fmtPct(r.dRps)} | ${r.errChange} | ${r.verdict} |`);
}
const text = md.join('\n') + '\n';
const out = opt('out');
if (out) writeFileSync(out, text);
console.log(text);
process.exit(regressions > 0 ? 1 : 0);
