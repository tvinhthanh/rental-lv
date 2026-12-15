// Copies the dev reference data from rental_db into rental_load (drops rental_load first).
// AuditLog and Notification are skipped: they are logs, not reference data.
//   docker exec rental-mongo-rs mongosh --quiet "mongodb://localhost:27018/rental_db?directConnection=true" /tmp/copy-base.js
const target = db.getSiblingDB('rental_load');
target.dropDatabase();
const skip = new Set(['AuditLog', 'Notification']);
for (const name of db.getCollectionNames()) {
  if (skip.has(name) || name.startsWith('system.')) continue;
  db[name].aggregate([{ $out: { db: 'rental_load', coll: name } }]);
}
print(target.getCollectionNames().map((c) => `${c}:${target[c].estimatedDocumentCount()}`).join(' '));
