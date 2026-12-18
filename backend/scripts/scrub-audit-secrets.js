// One-off migration (audit item 20): removes secrets (password hashes, plain passwords, tokens) from
// existing AuditLog.metadata, with the key list of src/modules/audit-log/redact.ts (new entries are
// redacted on write). Dry run by default:  node scripts/scrub-audit-secrets.js   then add --apply.
const path = require("path"); const fs = require("fs");
const backend = path.join(__dirname, "..");
for (const line of fs.readFileSync(path.join(backend, ".env"), "utf8").split(/\r?\n/)) { const m = line.match(/^DATABASE_URL\s*=\s*"?([^"]*)"?\s*$/); if (m) process.env.DATABASE_URL = m[1]; }
const { PrismaClient } = require(path.join(backend, "node_modules", "@prisma/client"));
const SECRET = /^(password|oldpassword|newpassword|confirmpassword|currentpassword|passwordhash|token|resettoken|accesstoken|refreshtoken|secret|apikey)$/i;
let hits = 0;
function redact(v) {
  if (v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map(redact);
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (SECRET.test(k) && x !== "[REDACTED]" && x !== "**HIDDEN**") { hits++; out[k] = "[REDACTED]"; } else out[k] = redact(x);
  }
  return out;
}
(async () => {
  const p = new PrismaClient(); const apply = process.argv.includes("--apply");
  let cursor, rows = 0, dirty = 0;
  for (;;) {
    const batch = await p.auditLog.findMany({ take: 500, ...(cursor && { skip: 1, cursor: { id: cursor } }), orderBy: { id: "asc" }, select: { id: true, metadata: true } });
    if (!batch.length) break;
    for (const r of batch) {
      rows++; const before = hits; const clean = redact(r.metadata);
      if (hits > before) { dirty++; if (apply) await p.auditLog.update({ where: { id: r.id }, data: { metadata: clean } }); }
    }
    cursor = batch[batch.length - 1].id;
  }
  console.log(JSON.stringify({ scanned: rows, rowsWithSecrets: dirty, secretFields: hits, applied: apply }));
  await p.$disconnect();
})();
