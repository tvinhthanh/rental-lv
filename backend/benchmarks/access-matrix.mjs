#!/usr/bin/env node
// Functional access test: calls every catalogued route once as ANON, ADMIN, EMPLOYEE, USER and CUSTOMER,
// and checks the status against the guard declared in the controller.
//   PASS      allowed → 2xx, or denied → 401/403
//   FAIL      allowed but got 4xx/5xx, or denied but got 2xx (guard not enforced)
//   FINDING   endpoint marked sensitive is readable by a non-staff role (works as coded, but probably shouldn't)
// Read-only (GET + login). Writes results/<stamp>_access.{json,md}. Exit 1 on any FAIL.
// Usage: node benchmarks/access-matrix.mjs [--base http://localhost:3001/api]

import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROLES, login, resolveIds, buildEndpoints, allowed, xff } from './endpoints.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const BASE = String(opt('base', process.env.BENCH_BASE || 'http://localhost:3001/api')).replace(/\/$/, '');
const ROLE_ORDER = ['ANON', ...Object.keys(ROLES)];

async function call(ep, token) {
  const headers = { ...xff(), ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  let body;
  if (ep.loginBody) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(ROLES.CUSTOMER);
  }
  const t0 = performance.now();
  try {
    const res = await fetch(BASE + ep.path, { method: ep.method, headers, body });
    const text = await res.text();
    return { status: res.status, ms: Math.round(performance.now() - t0), msg: res.status >= 400 ? text.slice(0, 160) : undefined };
  } catch (e) {
    return { status: 0, ms: 0, msg: String(e.message || e) };
  }
}

async function main() {
  const tokens = { ANON: null };
  for (const r of Object.keys(ROLES)) tokens[r] = await login(BASE, r);
  const ids = await resolveIds(BASE, tokens.ADMIN);
  const endpoints = buildEndpoints(ids);

  const rows = [];
  let fails = 0;
  let findings = 0;
  for (const ep of endpoints) {
    if (ep.needs && !ids[ep.needs]) {
      rows.push({ name: ep.name, path: ep.path, access: ep.access, skipped: `no ${ep.needs}` });
      continue;
    }
    const cells = {};
    for (const role of ROLE_ORDER) {
      const r = await call(ep, tokens[role]);
      const ok2xx = r.status >= 200 && r.status < 300;
      const denied = r.status === 401 || r.status === 403;
      let verdict;
      if (allowed(ep.access, role)) verdict = ok2xx ? 'PASS' : 'FAIL';
      else verdict = denied ? 'PASS' : ok2xx ? 'FAIL' : 'FAIL';
      if (verdict === 'PASS' && ok2xx && ep.sensitive && (role === 'ANON' || role === 'USER' || role === 'CUSTOMER')) verdict = 'FINDING';
      if (verdict === 'FAIL') fails++;
      if (verdict === 'FINDING') findings++;
      cells[role] = { ...r, verdict };
    }
    rows.push({ name: ep.name, method: ep.method, path: ep.path, access: ep.access, sensitive: !!ep.sensitive, cells });
    const line = ROLE_ORDER.map((r) => `${r}:${cells[r].status}${cells[r].verdict === 'PASS' ? '' : cells[r].verdict === 'FINDING' ? ' WARN' : ' FAIL'}`).join('  ');
    console.log(`${ep.name.padEnd(28)} [${ep.access.padEnd(6)}] ${line}`);
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outDir = path.join(__dirname, 'results');
  mkdirSync(outDir, { recursive: true });
  const report = { timestamp: new Date().toISOString(), base: BASE, roles: ROLE_ORDER, resolvedIds: ids, summary: { endpoints: rows.length, fails, findings }, rows };
  writeFileSync(path.join(outDir, `${stamp}_access.json`), JSON.stringify(report, null, 2));

  const icon = (c) => (c.verdict === 'PASS' ? `${c.status}` : c.verdict === 'FINDING' ? `${c.status} ⚠` : `${c.status} ❌`);
  const md = [
    '# API access matrix',
    '',
    `- Time: ${report.timestamp}`,
    `- Target: ${BASE}`,
    `- Result: **${fails} fail(s)**, **${findings} finding(s)** over ${rows.length} endpoints × ${ROLE_ORDER.length} roles`,
    '- Legend: plain = as expected · ❌ = FAIL (allowed role got an error, or denied role got data) · ⚠ = FINDING (sensitive data readable by anonymous/customer roles)',
    '',
    `| Endpoint | Path | Guard | ${ROLE_ORDER.join(' | ')} |`,
    `|---|---|---|${ROLE_ORDER.map(() => '---:').join('|')}|`,
  ];
  for (const r of rows) {
    if (r.skipped) { md.push(`| ${r.name} | \`${r.path}\` | ${r.access} | ${ROLE_ORDER.map(() => '—').join(' | ')} |`); continue; }
    md.push(`| ${r.name} | \`${r.path}\` | ${r.access} | ${ROLE_ORDER.map((x) => icon(r.cells[x])).join(' | ')} |`);
  }
  const failRows = rows.filter((r) => r.cells && Object.values(r.cells).some((c) => c.verdict === 'FAIL'));
  if (failRows.length) {
    md.push('', '## Failures', '');
    for (const r of failRows) for (const [role, c] of Object.entries(r.cells)) if (c.verdict === 'FAIL') md.push(`- **${r.name}** as ${role} → ${c.status}${c.msg ? `: \`${c.msg.replace(/\|/g, '/').replace(/\n/g, ' ')}\`` : ''}`);
  }
  writeFileSync(path.join(outDir, `${stamp}_access.md`), md.join('\n') + '\n');
  console.log(`\n${fails} fail(s), ${findings} finding(s). Saved benchmarks/results/${stamp}_access.{json,md}`);
  process.exit(fails ? 1 : 0);
}

main().catch((e) => { console.error(e.message || e); process.exit(2); });
