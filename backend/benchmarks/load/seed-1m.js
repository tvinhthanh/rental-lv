// Load-test data generator. Runs inside mongosh against a SEPARATE database (never rental_db):
//   docker cp benchmarks/load/seed-1m.js rental-mongo-rs:/tmp/seed-1m.js
//   docker exec rental-mongo-rs mongosh --quiet "mongodb://localhost:27018/rental_load?directConnection=true" /tmp/seed-1m.js
//
// Expects rental_load to already hold a copy of the reference data (see copy-base.js).
// Adds 47 branches (50 total), 1,000 vehicles, 100,000 users + customers and 1,000,000 bookings.
// Inserts in batches with a short pause between them so a laptop stays responsive.
// Deterministic (seeded PRNG), so two runs produce the same data.

const TARGET = { branches: 50, vehicles: 1000, customers: 100_000, bookings: 1_000_000 };
const BATCH = 5000;
const PAUSE_MS = 60;

if (db.getName() === 'rental_db') throw new Error('Refusing to seed the dev database');

let s = 42;
const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const DAY = 86400000;
const t0 = Date.now();
const log = (m) => print(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);

function insertAll(coll, total, make) {
  const start = Date.now();
  for (let i = 0; i < total; i += BATCH) {
    const docs = [];
    for (let j = i; j < Math.min(i + BATCH, total); j++) docs.push(make(j));
    db[coll].insertMany(docs, { ordered: false });
    if ((i / BATCH) % 20 === 19) log(`${coll}: ${i + BATCH}/${total}`);
    sleep(PAUSE_MS);
  }
  const secs = (Date.now() - start) / 1000;
  log(`${coll}: ${total} rows in ${secs.toFixed(1)}s (${Math.round(total / secs)} rows/s incl. pauses)`);
  return secs;
}

const timings = {};
const now = new Date();

// Branches: clone an existing one with unique code/slug.
const branchTpl = db.Branch.findOne();
const extraBranches = TARGET.branches - db.Branch.countDocuments();
if (extraBranches > 0) {
  timings.branches = insertAll('Branch', extraBranches, (i) => {
    const { _id, ...rest } = branchTpl;
    return { ...rest, _id: new ObjectId(), name: `Chi nhánh tải ${i + 1}`, code: `LT-BR-${i + 1}`, slug: `lt-branch-${i + 1}`, createdAt: now, updatedAt: now };
  });
}
const branchIds = db.Branch.find({}, { _id: 1 }).toArray().map((b) => b._id);

// Vehicles: clone existing ones, spread over all branches.
const vehicleTpls = db.Vehicle.find().toArray();
const statuses = ['AVAILABLE', 'AVAILABLE', 'AVAILABLE', 'RENTED', 'MAINTENANCE'];
timings.vehicles = insertAll('Vehicle', TARGET.vehicles, (i) => {
  const { _id, ...rest } = vehicleTpls[i % vehicleTpls.length];
  return {
    ...rest, _id: new ObjectId(), name: `${rest.name} #${i + 1}`,
    licensePlate: `LT-${String(i + 1).padStart(5, '0')}`, slug: `lt-vehicle-${i + 1}`,
    branchId: pick(branchIds), status: pick(statuses), viewCount: 0, createdAt: now, updatedAt: now,
  };
});
const vehicles = db.Vehicle.find({ licensePlate: /^LT-/ }, { _id: 1, branchId: 1 }).toArray();

// Customers, each with a User. Customer.userId is a non-sparse unique index, so at most one
// customer may have no user; walk-in customers without an account cannot be modelled at scale.
// The password is not a bcrypt hash, so these accounts can never log in.
const userIds = [];
timings.users = insertAll('User', TARGET.customers, (i) => {
  const _id = new ObjectId();
  userIds.push(_id);
  return { _id, email: `lt.customer${i + 1}@example.test`, password: '!load-test-no-login', name: `LT ${i + 1}`, role: 'CUSTOMER', isActive: true, createdAt: now, updatedAt: now };
});
const ho = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Phan', 'Vũ', 'Đặng', 'Bùi', 'Đỗ'];
const ten = ['An', 'Bình', 'Châu', 'Dũng', 'Giang', 'Hà', 'Khánh', 'Linh', 'Minh', 'Nam', 'Phúc', 'Quân', 'Trang', 'Vy'];
timings.customers = insertAll('Customer', TARGET.customers, (i) => {
  const spent = Math.round(rnd() * 200) * 500000;
  return {
    _id: new ObjectId(), fullName: `${pick(ho)} ${pick(ten)} ${i + 1}`,
    phone: `09${String(10000000 + i).slice(-8)}`, email: `lt.customer${i + 1}@example.test`,
    isVerified: rnd() < 0.7, loyaltyPoints: Math.floor(spent / 100000), loyaltyTier: 'BASIC', membershipTier: 'BASIC',
    totalSpent: spent, isCorporate: rnd() < 0.05, creditLimit: 0, userId: userIds[i],
    createdAt: new Date(Date.UTC(2023, 0, 1) + rnd() * 3 * 365 * DAY), updatedAt: now,
  };
});
const customerIds = db.Customer.find({ email: /^lt\.customer/ }, { _id: 1 }).toArray().map((c) => c._id);

// Bookings: 2023-01-01 .. 2026-12-31. Past ones are finished, future ones active.
const from = Date.UTC(2023, 0, 1);
const span = 4 * 365 * DAY;
timings.bookings = insertAll('Booking', TARGET.bookings, (i) => {
  const v = pick(vehicles);
  const pickup = new Date(from + Math.floor(rnd() * span / DAY) * DAY);
  const days = 1 + Math.floor(rnd() * 7);
  const ret = new Date(pickup.getTime() + days * DAY);
  const created = new Date(pickup.getTime() - Math.floor(rnd() * 30) * DAY);
  const r = rnd();
  const status = pickup < now
    ? (r < 0.82 ? 'COMPLETED' : 'CANCELLED')
    : (r < 0.4 ? 'PENDING' : r < 0.8 ? 'CONFIRMED' : r < 0.9 ? 'CONTRACTED' : 'CANCELLED');
  const base = days * (500000 + Math.floor(rnd() * 30) * 50000);
  const discount = rnd() < 0.1 ? Math.round(base * 0.1) : 0;
  return {
    _id: new ObjectId(), bookingCode: `LT-${String(i + 1).padStart(7, '0')}`,
    customerId: pick(customerIds), vehicleId: v._id, branchId: v.branchId,
    pickupDate: pickup, returnDate: ret, status,
    baseAmount: base, discountAmount: discount, totalAmount: base - discount,
    createdAt: created, updatedAt: created,
  };
});

const stats = db.stats(1024 * 1024);
log(`done. dataSize ${stats.dataSize.toFixed(0)} MB, storage ${stats.storageSize.toFixed(0)} MB, indexes ${stats.indexSize.toFixed(0)} MB`);
print(JSON.stringify({ timings, dataMB: stats.dataSize, storageMB: stats.storageSize, indexMB: stats.indexSize }));
