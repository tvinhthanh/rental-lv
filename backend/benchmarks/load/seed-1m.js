// Realistic load-test data. Runs inside mongosh against a SEPARATE database (never rental_db):
//   docker cp benchmarks/load/seed-1m.js rental-mongo-rs:/tmp/seed-1m.js
//   docker exec rental-mongo-rs mongosh --quiet "mongodb://localhost:27018/rental_load?directConnection=true" /tmp/seed-1m.js
//
// Expects rental_load to hold a copy of the reference data (copy-base.js) with indexes (prisma db push).
// Deterministic (seeded PRNG), so two runs produce the same data. Batches with a short pause between them
// so a laptop stays responsive.
//
// What makes it realistic rather than random:
// - 50 branches in real cities (post-2025 province names), with coordinates and local landline numbers.
// - ~4,800 cars from the models rental companies in Vietnam actually run, priced by their price list,
//   with plates from the branch's province (C series for pickups) and model years each model was sold in.
// - Each car has one timeline: bookings never overlap, there are cleaning gaps and maintenance stops,
//   and the fleet grows over time. 1M bookings over 4 years need ~4,800 cars at ~65% utilisation.
// - Demand follows the calendar: Tết, 30/4–1/5, 2/9 and summer are busy, the weeks after Tết and the rainy
//   season are quiet; weekend days and holidays are charged at the weekend/holiday rate.
// - 200,000 customers with common Vietnamese names, valid mobile prefixes, CCCD and licence numbers.
//   ~30% are walk-ins without an account. Repeat business follows a power law: a few corporate and
//   regular customers make many bookings, most make one or two. Tourist branches serve mostly out-of-town customers.
// - Finished bookings have an invoice (with occasional surcharges) and a payment; customer totals,
//   loyalty points and tiers are derived from what they actually paid.
// E-mail addresses use example.com so nothing can ever be sent to a real person.

const TARGET = { branches: 50, vehicles: 4800, customers: 200_000, bookings: 1_000_000 };
const CANCEL_RATE = 0.115;
const UTILISATION_DUR_MEAN = 3.4; // mean rental length in days, from DURATIONS below
// Days lost per kept booking besides the idle gap: weekend shifts, cleaning, maintenance stops, longer
// Tết trips and future slots nobody has booked yet. Measured: without it a run produced 830k, not 1M.
const OVERHEAD_DAYS = 1.0;
const BATCH = 5000;
const PAUSE_MS = 60;

if (db.getName() === 'rental_db') throw new Error('Refusing to seed the dev database');

let s = 20261216;
const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const between = (a, b) => a + Math.floor(rnd() * (b - a + 1));
function weighted(items, w = (x) => x.w) {
  let total = 0;
  for (const it of items) total += w(it);
  let r = rnd() * total;
  for (const it of items) if ((r -= w(it)) < 0) return it;
  return items[items.length - 1];
}
const HOUR = 3600000;
const DAY = 24 * HOUR;
const VN = 7 * HOUR; // UTC+7
const t0 = Date.now();
const log = (m) => print(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);
const now = new Date();
const NOW = now.getTime();
const HISTORY_FROM = Date.UTC(2023, 0, 1) - VN;
const HORIZON = NOW + 60 * DAY; // future bookings up to two months ahead (only those already made)

// ---------- buffered inserts ----------
const buffers = {};
const counts = {};
function add(coll, doc) {
  (buffers[coll] ??= []).push(doc);
  if (buffers[coll].length >= BATCH) flush(coll);
}
function flush(coll) {
  const docs = buffers[coll];
  if (!docs || !docs.length) return;
  db[coll].insertMany(docs, { ordered: false });
  counts[coll] = (counts[coll] ?? 0) + docs.length;
  buffers[coll] = [];
  sleep(PAUSE_MS);
}
const flushAll = () => Object.keys(buffers).forEach(flush);

// ---------- reference data ----------
const cat = {};
db.VehicleCategory.find().forEach((c) => (cat[c.code] = c._id));
const pl = {};
db.PriceList.find().forEach((p) => (pl[p.name.replace('Bảng giá ', '')] = p));
const brand = {};
db.VehicleBrand.find().forEach((b) => (brand[b.slug] = b._id));
for (const need of ['Sedan phổ thông', 'Sedan cao cấp', 'SUV gia đình', 'MPV 7 chỗ', 'Xe Sang', 'Xe Bán Tải']) {
  if (!pl[need]) throw new Error(`Missing price list "${need}": run scripts/fix-reference-data.js on rental_db, then copy-base.js`);
}

// ---------- calendar ----------
const LUNAR_NEW_YEAR = ['2023-01-22', '2024-02-10', '2025-01-29', '2026-02-17', '2027-02-06'].map((d) => Date.parse(d + 'T00:00:00+07:00'));
const HUNG_KINGS = ['2023-04-29', '2024-04-18', '2025-04-07', '2026-04-26'].map((d) => Date.parse(d + 'T00:00:00+07:00'));
function localParts(ms) {
  const d = new Date(ms + VN);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), wd: d.getUTCDay(), h: d.getUTCHours() };
}
const dayStart = (ms) => ms - ((ms + VN) % DAY + DAY) % DAY;
function nearLny(ms) {
  for (const t of LUNAR_NEW_YEAR) {
    const diff = Math.round((dayStart(ms) - t) / DAY);
    if (diff >= -30 && diff <= 30) return diff;
  }
  return null;
}
function isHoliday(ms) {
  const { m, d } = localParts(ms);
  const lny = nearLny(ms);
  if (lny !== null && lny >= -1 && lny <= 4) return true;
  if ((m === 4 && d === 30) || (m === 5 && d === 1) || (m === 9 && (d === 1 || d === 2)) || (m === 1 && d === 1)) return true;
  return HUNG_KINGS.some((t) => dayStart(ms) === t);
}
/** Multiplier on idle time between rentals: < 1 busy, > 1 quiet. */
function demandGap(ms, tourist) {
  const { m, d } = localParts(ms);
  const lny = nearLny(ms);
  if (lny !== null && lny >= -12 && lny <= 6) return 0.15;
  if (lny !== null && lny > 6 && lny <= 25) return 1.8;
  if ((m === 4 && d >= 26) || (m === 5 && d <= 4)) return 0.25;
  if ((m === 8 && d >= 29) || (m === 9 && d <= 3)) return 0.35;
  if (HUNG_KINGS.some((t) => Math.abs(dayStart(ms) - t) <= DAY)) return 0.5;
  if (m === 12 && d >= 22) return 0.6;
  if ((m >= 6 && m <= 7) || (m === 8 && d <= 20)) return tourist ? 0.45 : 0.7;
  if ((m === 9 && d >= 10) || m === 10 || m === 11) return tourist ? 1.6 : 1.25;
  return 1;
}

// ---------- branches ----------
// [area, street, city/province, plate code, landline prefix, lat, lng, weight, tourist]
const BRANCHES = [
  ['Tân Bình', 'Cộng Hòa', 'TP. Hồ Chí Minh', '51', '028', 10.8013, 106.6526, 1.4],
  ['Tân Sơn Nhất', 'Trường Sơn', 'TP. Hồ Chí Minh', '51', '028', 10.8130, 106.6650, 1.5],
  ['Phú Nhuận', 'Phan Xích Long', 'TP. Hồ Chí Minh', '51', '028', 10.7995, 106.6890, 1.1],
  ['Bình Thạnh', 'Điện Biên Phủ', 'TP. Hồ Chí Minh', '51', '028', 10.8008, 106.7100, 1.2],
  ['Quận 3', 'Võ Văn Tần', 'TP. Hồ Chí Minh', '51', '028', 10.7765, 106.6900, 1.1],
  ['Quận 7', 'Nguyễn Thị Thập', 'TP. Hồ Chí Minh', '51', '028', 10.7380, 106.7180, 1.2],
  ['Quận 10', 'Ba Tháng Hai', 'TP. Hồ Chí Minh', '51', '028', 10.7680, 106.6670, 1.0],
  ['Thủ Đức', 'Võ Văn Ngân', 'TP. Hồ Chí Minh', '51', '028', 10.8506, 106.7720, 1.1],
  ['Thảo Điền', 'Xuân Thủy', 'TP. Hồ Chí Minh', '51', '028', 10.8030, 106.7340, 0.9],
  ['Gò Vấp', 'Quang Trung', 'TP. Hồ Chí Minh', '51', '028', 10.8380, 106.6650, 1.0],
  ['Tân Phú', 'Lũy Bán Bích', 'TP. Hồ Chí Minh', '51', '028', 10.7800, 106.6330, 0.9],
  ['Bình Tân', 'Kinh Dương Vương', 'TP. Hồ Chí Minh', '51', '028', 10.7500, 106.6100, 0.9],
  ['Thủ Dầu Một', 'Đại lộ Bình Dương', 'TP. Hồ Chí Minh', '61', '0274', 10.9800, 106.6520, 0.9],
  ['Vũng Tàu', 'Thùy Vân', 'TP. Hồ Chí Minh', '72', '0254', 10.3460, 107.0840, 1.0, true],
  ['Hoàn Kiếm', 'Hàng Bài', 'Hà Nội', '30', '024', 21.0220, 105.8530, 1.2],
  ['Đống Đa', 'Đường Láng', 'Hà Nội', '30', '024', 21.0120, 105.8070, 1.1],
  ['Ba Đình', 'Kim Mã', 'Hà Nội', '30', '024', 21.0310, 105.8250, 1.0],
  ['Tây Hồ', 'Lạc Long Quân', 'Hà Nội', '30', '024', 21.0650, 105.8100, 0.9],
  ['Hai Bà Trưng', 'Minh Khai', 'Hà Nội', '30', '024', 20.9960, 105.8580, 1.0],
  ['Long Biên', 'Nguyễn Văn Cừ', 'Hà Nội', '30', '024', 21.0450, 105.8770, 0.9],
  ['Thanh Xuân', 'Nguyễn Trãi', 'Hà Nội', '30', '024', 20.9930, 105.8040, 1.0],
  ['Nam Từ Liêm', 'Phạm Hùng', 'Hà Nội', '30', '024', 21.0170, 105.7810, 1.0],
  ['Hà Đông', 'Quang Trung', 'Hà Nội', '30', '024', 20.9710, 105.7790, 0.9],
  ['Nội Bài', 'Võ Văn Kiệt', 'Hà Nội', '30', '024', 21.2050, 105.8060, 1.3],
  ['Sơn Trà', 'Võ Nguyên Giáp', 'Đà Nẵng', '43', '0236', 16.0610, 108.2470, 1.0, true],
  ['Sân bay Đà Nẵng', 'Nguyễn Văn Linh', 'Đà Nẵng', '43', '0236', 16.0600, 108.2070, 1.3, true],
  ['Hội An', 'Hai Bà Trưng', 'Đà Nẵng', '92', '0235', 15.8790, 108.3270, 0.9, true],
  ['Lê Chân', 'Lê Hồng Phong', 'Hải Phòng', '15', '0225', 20.8440, 106.6930, 0.9],
  ['Hải Dương', 'Nguyễn Lương Bằng', 'Hải Phòng', '34', '0220', 20.9400, 106.3300, 0.6],
  ['Hạ Long', 'Trần Quốc Nghiễn', 'Quảng Ninh', '14', '0203', 20.9510, 107.0800, 0.9, true],
  ['Huế', 'Lê Lợi', 'Huế', '75', '0234', 16.4640, 107.5900, 0.8, true],
  ['Nha Trang', 'Trần Phú', 'Khánh Hòa', '79', '0258', 12.2450, 109.1960, 1.1, true],
  ['Cam Ranh', 'Nguyễn Tất Thành', 'Khánh Hòa', '79', '0258', 11.9980, 109.2190, 0.8, true],
  ['Đà Lạt', 'Trần Phú', 'Lâm Đồng', '49', '0263', 11.9400, 108.4370, 1.1, true],
  ['Phan Thiết', 'Nguyễn Đình Chiểu', 'Lâm Đồng', '86', '0252', 10.9500, 108.2400, 0.8, true],
  ['Phú Quốc', 'Trần Hưng Đạo', 'An Giang', '68', '0297', 10.2170, 103.9600, 1.1, true],
  ['Rạch Giá', 'Nguyễn Trung Trực', 'An Giang', '68', '0297', 10.0120, 105.0800, 0.5],
  ['Ninh Kiều', 'Hòa Bình', 'Cần Thơ', '65', '0292', 10.0340, 105.7850, 0.8],
  ['Cái Răng', 'Võ Nguyên Giáp', 'Cần Thơ', '65', '0292', 10.0000, 105.7700, 0.5],
  ['Biên Hòa', 'Phạm Văn Thuận', 'Đồng Nai', '60', '0251', 10.9530, 106.8370, 0.8],
  ['Vinh', 'Quang Trung', 'Nghệ An', '37', '0238', 18.6730, 105.6920, 0.7],
  ['Quy Nhơn', 'An Dương Vương', 'Gia Lai', '77', '0256', 13.7600, 109.2190, 0.8, true],
  ['Thanh Hóa', 'Lê Lợi', 'Thanh Hóa', '36', '0237', 19.8070, 105.7760, 0.6],
  ['Ninh Bình', 'Đinh Tiên Hoàng', 'Ninh Bình', '35', '0229', 20.2510, 105.9740, 0.6, true],
  ['Buôn Ma Thuột', 'Lê Duẩn', 'Đắk Lắk', '47', '0262', 12.6670, 108.0380, 0.5],
  ['Sa Pa', 'Ngũ Chỉ Sơn', 'Lào Cai', '24', '0214', 22.3360, 103.8440, 0.6, true],
  ['Thủ Thiêm', 'Mai Chí Thọ', 'TP. Hồ Chí Minh', '51', '028', 10.7750, 106.7220, 0.9],
];
const slugify = (x) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const landline = (prefix) => (prefix.length === 3 ? `${prefix} ${between(3000, 3999)} ${between(1000, 9999)}` : `${prefix} ${between(380, 399)} ${between(1000, 9999)}`);

// The 3 dev branches stay; add the rest.
const devBranchMeta = {
  'CN-Q1': ['TP. Hồ Chí Minh', '51', 1.5, false],
  'CN-HN': ['Hà Nội', '30', 1.2, false],
  'CN-DN': ['Đà Nẵng', '43', 1.1, true],
};
const branches = [];
db.Branch.find().forEach((b) => {
  const m = devBranchMeta[b.code] ?? ['TP. Hồ Chí Minh', '51', 1, false];
  branches.push({ _id: b._id, city: m[0], plate: m[1], w: m[2], tourist: m[3] });
});
for (const [area, street, city, plate, phonePrefix, lat, lng, w, tourist] of BRANCHES.slice(0, TARGET.branches - branches.length)) {
  const _id = new ObjectId();
  const code = 'CN-' + slugify(area).toUpperCase().replace(/-/g, '');
  const shortCity = city === 'TP. Hồ Chí Minh' ? 'TP. HCM' : city;
  add('Branch', {
    _id, name: `Chi nhánh ${area} - ${shortCity}`, code, slug: `chi-nhanh-${slugify(area)}`,
    address: `${between(1, 350)} ${street}, ${city}`, city: city.replace('TP. ', ''), country: 'Việt Nam',
    phone: landline(phonePrefix), email: `${slugify(area).replace(/-/g, '')}@example.com`,
    latitude: lat, longitude: lng, businessHours: '07:00 – 21:00, tất cả các ngày', isActive: true,
    createdAt: new Date(HISTORY_FROM - between(30, 400) * DAY), updatedAt: now,
  });
  branches.push({ _id, city, plate, w, tourist: !!tourist });
}
flush('Branch');
log(`branches: ${branches.length}`);

// ---------- customers (generated first so bookings can reference them; inserted at the end) ----------
const HO = [['Nguyễn', 38], ['Trần', 11], ['Lê', 9.5], ['Phạm', 7.1], ['Hoàng', 5.1], ['Huỳnh', 4], ['Phan', 4.5], ['Vũ', 3.9], ['Võ', 3.5], ['Đặng', 2.1], ['Bùi', 2], ['Đỗ', 1.4], ['Hồ', 1.3], ['Ngô', 1.3], ['Dương', 1], ['Lý', 0.5]].map(([n, w]) => ({ n, w }));
const DEM = { M: ['Văn', 'Đức', 'Minh', 'Quốc', 'Hữu', 'Thành', 'Hoàng', 'Anh', 'Gia', 'Tuấn', 'Công', 'Ngọc'], F: ['Thị', 'Ngọc', 'Thu', 'Thanh', 'Phương', 'Mai', 'Bảo', 'Khánh', 'Minh', 'Hồng', 'Thùy', 'Kim'] };
const TEN = {
  M: ['Anh', 'Bảo', 'Cường', 'Dũng', 'Duy', 'Đạt', 'Đức', 'Hải', 'Hiếu', 'Hoàng', 'Hùng', 'Huy', 'Khang', 'Khoa', 'Kiên', 'Long', 'Lâm', 'Minh', 'Nam', 'Nghĩa', 'Phong', 'Phúc', 'Quang', 'Quân', 'Sơn', 'Tài', 'Thắng', 'Thành', 'Thịnh', 'Toàn', 'Trung', 'Tuấn', 'Tùng', 'Việt', 'Vinh', 'Vũ'],
  F: ['Anh', 'Châu', 'Chi', 'Diệp', 'Dung', 'Giang', 'Hà', 'Hân', 'Hạnh', 'Hằng', 'Hiền', 'Hoa', 'Hương', 'Huyền', 'Lan', 'Linh', 'Loan', 'Ly', 'Mai', 'My', 'Nga', 'Ngân', 'Nhung', 'Nhi', 'Oanh', 'Phương', 'Quỳnh', 'Tâm', 'Thảo', 'Thu', 'Thủy', 'Trang', 'Trâm', 'Uyên', 'Vân', 'Vy', 'Yến'],
};
const MOBILE = [
  ...['086', '096', '097', '098', '032', '033', '034', '035', '036', '037', '038', '039'].map((p) => ({ p, w: 55 / 12 })),
  ...['088', '091', '094', '081', '082', '083', '084', '085'].map((p) => ({ p, w: 25 / 8 })),
  ...['089', '090', '093', '070', '076', '077', '078', '079'].map((p) => ({ p, w: 18 / 8 })),
  ...['092', '056', '058'].map((p) => ({ p, w: 2 / 3 })),
];
// CCCD province codes (first 3 digits), by customer's home city.
const CCCD = { 'TP. Hồ Chí Minh': '079', 'Hà Nội': '001', 'Đà Nẵng': '048', 'Hải Phòng': '031', 'Quảng Ninh': '022', 'Huế': '046', 'Khánh Hòa': '056', 'Lâm Đồng': '068', 'An Giang': '089', 'Cần Thơ': '092', 'Đồng Nai': '075', 'Nghệ An': '040', 'Gia Lai': '064', 'Thanh Hóa': '038', 'Ninh Bình': '037', 'Đắk Lắk': '066', 'Lào Cai': '010' };
const STREETS = ['Lê Lợi', 'Trần Hưng Đạo', 'Nguyễn Trãi', 'Hai Bà Trưng', 'Lý Thường Kiệt', 'Nguyễn Du', 'Phan Chu Trinh', 'Quang Trung', 'Lê Duẩn', 'Nguyễn Văn Linh', 'Hùng Vương', 'Trần Phú', 'Điện Biên Phủ', 'Nguyễn Huệ', 'Bà Triệu'];
const COMPANIES = ['Công ty TNHH Thương mại Minh Phát', 'Công ty CP Du lịch Sao Việt', 'Công ty TNHH Xây dựng Hòa Bình An', 'Công ty CP Truyền thông Ánh Dương', 'Công ty TNHH Dược phẩm Tâm An', 'Công ty CP Sự kiện Kim Long', 'Công ty TNHH Logistics Đông Á', 'Công ty CP Giáo dục Trí Việt'];

// Customers live where there are branches, more of them in big cities.
const homeCities = {};
for (const b of branches) homeCities[b.city] = (homeCities[b.city] ?? 0) + (b.tourist ? b.w * 0.4 : b.w);
homeCities['TP. Hồ Chí Minh'] *= 1.3;
homeCities['Hà Nội'] *= 1.3;
const cityList = Object.entries(homeCities).map(([city, w]) => ({ city, w }));

const usedPhones = new Set();
const C = TARGET.customers;
const cust = new Array(C);
const spent = new Float64Array(C);
const firstSeen = new Float64Array(C).fill(Infinity);
const byCity = {};
for (let i = 0; i < C; i++) {
  const g = rnd() < 0.56 ? 'M' : 'F';
  const ho = weighted(HO).n;
  const fullName = `${ho} ${pick(DEM[g])} ${pick(TEN[g])}`;
  let phone;
  do phone = weighted(MOBILE).p + String(between(0, 9999999)).padStart(7, '0');
  while (usedPhones.has(phone));
  usedPhones.add(phone);
  const city = weighted(cityList).city;
  const corporate = rnd() < 0.02;
  const hasAccount = corporate || rnd() < 0.7;
  const c = { _id: new ObjectId(), i, g, fullName, phone, city, corporate, hasAccount, memberTier: null };
  if (hasAccount && rnd() < 0.055) {
    c.memberTier = rnd() < 0.22 ? 'VIP' : 'PREMIUM';
    c.memberSince = NOW - between(20, 360) * DAY;
    c.memberUntil = NOW + between(5, 330) * DAY;
  }
  cust[i] = c;
  (byCity[city] ??= []).push(i);
}
// Corporate and frequent renters first, so the power-law pick below lands on them most often.
for (const city in byCity) {
  const arr = byCity[city];
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  arr.sort((a, b) => Number(cust[b].corporate) - Number(cust[a].corporate));
}
// Travellers come mostly from the two big cities.
const travellerCities = cityList.map(({ city, w }) => ({ city, w: city === 'TP. Hồ Chí Minh' || city === 'Hà Nội' ? w * 3 : w }));
function pickCustomer(branch) {
  const local = branch.tourist ? 0.35 : 0.78;
  let city = branch.city;
  if (rnd() >= local || !byCity[city]) {
    do city = weighted(travellerCities).city; while (city === branch.city && rnd() < 0.8);
  }
  const pool = byCity[city];
  return pool[Math.floor(pool.length * Math.pow(rnd(), 2.6))];
}
log(`customers generated: ${C}`);

// ---------- fleet ----------
// [brand slug, name, model, category, price list, vehicleType, seats, fuel, transmission, min year, max year, weight, photo]
const MODELS = [
  ['toyota', 'Toyota Vios 1.5G CVT', 'Vios 1.5G', 'SEDAN', 'Sedan phổ thông', 'Sedan', 5, 'Xăng', 'Tự động', 2019, 2025, 12],
  ['toyota', 'Toyota Vios 1.5E MT', 'Vios 1.5E', 'SEDAN', 'Sedan phổ thông', 'Sedan', 5, 'Xăng', 'Số sàn', 2019, 2024, 4],
  ['hyundai', 'Hyundai Accent 1.5 AT', 'Accent 1.5', 'SEDAN', 'Sedan phổ thông', 'Sedan', 5, 'Xăng', 'Tự động', 2019, 2025, 10],
  ['honda', 'Honda City RS', 'City RS', 'SEDAN', 'Sedan phổ thông', 'Sedan', 5, 'Xăng', 'Tự động', 2021, 2025, 6],
  ['mazda', 'Mazda2 1.5 Luxury', 'Mazda2', 'SEDAN', 'Sedan phổ thông', 'Sedan', 5, 'Xăng', 'Tự động', 2020, 2025, 3],
  ['kia', 'Kia Soluto 1.4 AT', 'Soluto', 'SEDAN', 'Sedan phổ thông', 'Sedan', 5, 'Xăng', 'Tự động', 2019, 2024, 3],
  ['toyota', 'Toyota Camry 2.5Q', 'Camry 2.5Q', 'SEDAN', 'Sedan cao cấp', 'Sedan', 5, 'Xăng', 'Tự động', 2019, 2025, 4, '/cars/camry.webp'],
  ['mazda', 'Mazda6 2.0 Premium', 'Mazda6', 'SEDAN', 'Sedan cao cấp', 'Sedan', 5, 'Xăng', 'Tự động', 2020, 2024, 2],
  ['kia', 'Kia K5 2.0 Luxury', 'K5', 'SEDAN', 'Sedan cao cấp', 'Sedan', 5, 'Xăng', 'Tự động', 2022, 2025, 2],
  ['honda', 'Honda Accord 1.5 Turbo', 'Accord', 'SEDAN', 'Sedan cao cấp', 'Sedan', 5, 'Xăng', 'Tự động', 2019, 2023, 1],
  ['vinfast', 'VinFast Lux A2.0 Standard', 'Lux A2.0', 'SEDAN', 'Sedan cao cấp', 'Sedan', 5, 'Xăng', 'Tự động', 2019, 2022, 2, '/cars/luxa.webp'],
  ['mazda', 'Mazda CX-5 2.0 Premium', 'CX-5', 'SUV', 'SUV gia đình', 'SUV', 5, 'Xăng', 'Tự động', 2019, 2025, 5],
  ['hyundai', 'Hyundai Santa Fe 2.2 Dầu', 'Santa Fe', 'SUV', 'SUV gia đình', 'SUV', 7, 'Dầu (Diesel)', 'Tự động', 2019, 2025, 4],
  ['toyota', 'Toyota Fortuner 2.4 AT 4x2', 'Fortuner', 'SUV', 'SUV gia đình', 'SUV', 7, 'Dầu (Diesel)', 'Tự động', 2020, 2025, 4],
  ['ford', 'Ford Everest Titanium 2.0', 'Everest', 'SUV', 'SUV gia đình', 'SUV', 7, 'Dầu (Diesel)', 'Tự động', 2022, 2025, 3],
  ['kia', 'Kia Sorento 2.2D Premium', 'Sorento', 'SUV', 'SUV gia đình', 'SUV', 7, 'Dầu (Diesel)', 'Tự động', 2021, 2025, 2],
  ['honda', 'Honda CR-V L', 'CR-V', 'SUV', 'SUV gia đình', 'SUV', 7, 'Xăng', 'Tự động', 2019, 2025, 3],
  ['hyundai', 'Hyundai Tucson 2.0 Đặc biệt', 'Tucson', 'SUV', 'SUV gia đình', 'SUV', 5, 'Xăng', 'Tự động', 2022, 2025, 2],
  ['vinfast', 'VinFast VF8 Plus', 'VF8', 'SUV', 'SUV gia đình', 'SUV', 5, 'Điện', 'Tự động', 2023, 2025, 3],
  ['mitsubishi', 'Mitsubishi Xpander AT Premium', 'Xpander', 'SUV', 'MPV 7 chỗ', 'MPV', 7, 'Xăng', 'Tự động', 2019, 2025, 10],
  ['toyota', 'Toyota Innova Cross 2.0V', 'Innova Cross', 'SUV', 'MPV 7 chỗ', 'MPV', 7, 'Xăng', 'Tự động', 2023, 2025, 4],
  ['toyota', 'Toyota Veloz Cross Top', 'Veloz Cross', 'SUV', 'MPV 7 chỗ', 'MPV', 7, 'Xăng', 'Tự động', 2022, 2025, 4],
  ['suzuki', 'Suzuki XL7 1.5 AT', 'XL7', 'SUV', 'MPV 7 chỗ', 'MPV', 7, 'Xăng', 'Tự động', 2020, 2025, 3],
  ['kia', 'Kia Carens 1.5 Premium', 'Carens', 'SUV', 'MPV 7 chỗ', 'MPV', 7, 'Xăng', 'Tự động', 2022, 2025, 2],
  ['mercedes-benz', 'Mercedes-Benz C300 AMG', 'C300 AMG', 'LUXURY', 'Xe Sang', 'Luxury', 5, 'Xăng', 'Tự động', 2022, 2025, 3, '/cars/c300.webp'],
  ['mercedes-benz', 'Mercedes-Benz E300 AMG', 'E300 AMG', 'LUXURY', 'Xe Sang', 'Luxury', 5, 'Xăng', 'Tự động', 2021, 2025, 1],
  ['bmw', 'BMW 320i Sport Line', '320i', 'LUXURY', 'Xe Sang', 'Luxury', 5, 'Xăng', 'Tự động', 2019, 2025, 2],
  ['bmw', 'BMW 530i M Sport', '530i', 'LUXURY', 'Xe Sang', 'Luxury', 5, 'Xăng', 'Tự động', 2020, 2025, 1],
  ['lexus', 'Lexus ES 250', 'ES 250', 'LUXURY', 'Xe Sang', 'Luxury', 5, 'Xăng', 'Tự động', 2019, 2025, 1],
  ['ford', 'Ford Ranger Wildtrak 2.0L Bi-Turbo', 'Ranger Wildtrak', 'PICKUP', 'Xe Bán Tải', 'Pickup', 5, 'Dầu (Diesel)', 'Tự động', 2022, 2025, 4],
  ['ford', 'Ford Ranger XLS 2.0L AT', 'Ranger XLS', 'PICKUP', 'Xe Bán Tải', 'Pickup', 5, 'Dầu (Diesel)', 'Tự động', 2022, 2025, 4],
  ['toyota', 'Toyota Hilux 2.4 AT 4x2', 'Hilux', 'PICKUP', 'Xe Bán Tải', 'Pickup', 5, 'Dầu (Diesel)', 'Tự động', 2020, 2025, 2],
  ['mitsubishi', 'Mitsubishi Triton Athlete', 'Triton Athlete', 'PICKUP', 'Xe Bán Tải', 'Pickup', 5, 'Dầu (Diesel)', 'Tự động', 2024, 2025, 2],
  ['nissan', 'Nissan Navara VL 2.5 AT', 'Navara', 'PICKUP', 'Xe Bán Tải', 'Pickup', 5, 'Dầu (Diesel)', 'Tự động', 2021, 2025, 1],
].map(([b, name, model, category, list, vehicleType, seats, fuel, trans, minY, maxY, w, photo]) => {
  if (!brand[b]) throw new Error(`Missing brand ${b}: run scripts/fix-reference-data.js first`);
  return { brandId: brand[b], name, model, categoryId: cat[category], priceList: pl[list], vehicleType, seats, fuel, trans, minY, maxY, w, photo };
});
const COLORS = [['Trắng', 30], ['Đen', 20], ['Bạc', 15], ['Xám', 12], ['Đỏ', 8], ['Xanh', 7], ['Nâu', 4], ['Cam', 2], ['Vàng cát', 2]].map(([n, w]) => ({ n, w }));
const CAR_SERIES = ['A', 'F', 'G', 'H', 'K'];
const usedPlates = new Set();
function plateFor(province, pickup) {
  let p;
  do {
    const series = pickup ? 'C' : pick(CAR_SERIES);
    p = `${province}${series}-${String(between(100, 999))}.${String(between(0, 99)).padStart(2, '0')}`;
  } while (usedPlates.has(p));
  usedPlates.add(p);
  return p;
}

// Rental length in days: mostly short city trips, some long rentals.
const DURATIONS = [[1, 30], [2, 25], [3, 17], [4, 8], [5, 5], [6, 3], [7, 5], [10, 3], [14, 2], [21, 1], [30, 1]].map(([d, w]) => ({ d, w }));
const LEADS = [[0, 0, 15], [1, 3, 35], [4, 14, 30], [15, 45, 17], [46, 90, 3]].map(([a, b, w]) => ({ a, b, w }));
const PICKUP_HOURS = [[7, 6], [8, 12], [9, 12], [10, 9], [11, 6], [12, 4], [13, 5], [14, 7], [15, 7], [16, 8], [17, 10], [18, 9], [19, 4], [20, 1]].map(([h, w]) => ({ h, w }));
const CANCEL_REASONS = ['Khách đổi lịch trình', 'Khách tìm được xe khác', 'Không liên hệ được khách', 'Khách không đủ giấy tờ', 'Thời tiết xấu, hoãn chuyến', 'Đặt trùng, khách hủy một đơn'];
const SURCHARGES = [['Trả xe trễ', 200000, 1000000, 40], ['Bù nhiên liệu', 100000, 500000, 30], ['Vệ sinh xe', 150000, 300000, 20], ['Phạt nguội', 800000, 3000000, 5], ['Vượt km cho phép', 200000, 800000, 5]].map(([n, a, b, w]) => ({ n, a, b, w }));

const usedCodes = new Set();
const hex = (n) => { let x = ''; for (let i = 0; i < n; i++) x += '0123456789ABCDEF'[Math.floor(rnd() * 16)]; return x; };
function uniqueCode(prefix, n) { let c; do c = prefix + hex(n); while (usedCodes.has(c)); usedCodes.add(c); return c; }
const alnum = (n) => { let x = ''; for (let i = 0; i < n; i++) x += 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[Math.floor(rnd() * 62)]; return x; };
const expGap = (mean) => -Math.log(1 - rnd()) * mean;

// Fleet per branch, proportional to branch weight; 55% of cars from the start, the rest join over time.
const totalW = branches.reduce((a, b) => a + b.w, 0);
const fleet = [];
for (const b of branches) {
  const n = Math.round((TARGET.vehicles * b.w) / totalW);
  for (let k = 0; k < n; k++) {
    const m = weighted(MODELS);
    let join = rnd() < 0.55 ? HISTORY_FROM : HISTORY_FROM + rnd() * (Date.UTC(2026, 5, 30) - HISTORY_FROM);
    const year = between(m.minY, m.maxY);
    join = Math.max(join, Date.UTC(year - 1, 9, 1)); // a car can't join before its model year is on sale
    if (join > NOW - 30 * DAY) join = NOW - between(30, 120) * DAY;
    fleet.push({ b, m, year, join: dayStart(join) });
  }
}
// Mean idle gap so the whole fleet lands near the booking target at ~65% utilisation.
let activeDays = 0;
for (const v of fleet) activeDays += (NOW - v.join) / DAY;
const kept = TARGET.bookings * (1 - CANCEL_RATE);
const GAP_MEAN = Math.max(0.3, activeDays / kept - UTILISATION_DUR_MEAN - OVERHEAD_DAYS);
log(`fleet: ${fleet.length} cars, ${Math.round(activeDays)} car-days, mean idle gap ${GAP_MEAN.toFixed(2)} days`);

// ---------- bookings, invoices, payments ----------
let nBookings = 0;
const status = { COMPLETED: 0, CANCELLED: 0, ONGOING: 0, PENDING: 0, CONFIRMED: 0, CONTRACTED: 0 };
function rentalPrice(p, pickup, days) {
  let sum = 0;
  for (let k = 0; k < days; k++) {
    const t = pickup + k * DAY;
    const wd = localParts(t).wd;
    sum += isHoliday(t) ? p.holidayRate ?? p.weekendRate ?? p.dailyRate : wd === 0 || wd === 6 ? p.weekendRate ?? p.dailyRate : p.dailyRate;
  }
  return sum;
}

for (const v of fleet) {
  const vid = new ObjectId();
  const { b, m } = v;
  let t = v.join + between(0, 5) * DAY + 8 * HOUR;
  let nextService = t + between(80, 140) * DAY;
  let completedDays = 0;
  let completed = 0;
  let vStatus = 'AVAILABLE';

  while (t < HORIZON) {
    // Idle time before the next rental, shorter in busy seasons; a few customers shift trips to the weekend.
    t += expGap(GAP_MEAN * demandGap(t, b.tourist)) * DAY;
    if (t > nextService) {
      const back = t + between(1, 3) * DAY;
      if (NOW >= t && NOW < back) vStatus = 'MAINTENANCE';
      t = back;
      nextService = t + between(80, 140) * DAY;
    }
    let day = dayStart(t);
    const wd = localParts(day).wd;
    if ((wd === 2 || wd === 3) && rnd() < 0.3) day += (5 - wd) * DAY; // Tue/Wed → Fri
    const hour = weighted(PICKUP_HOURS).h;
    let pickup = day + hour * HOUR; // day is local midnight, so this is local time
    if (pickup < t) pickup += DAY;
    if (pickup >= HORIZON) break;

    const lny = nearLny(pickup);
    let days = weighted(DURATIONS).d;
    if (lny !== null && lny >= -3 && lny <= 2) days = Math.max(days, between(4, 9)); // Tết trips are long
    const ret = pickup + days * DAY + between(-2, 2) * HOUR;

    const lead = weighted(LEADS);
    let leadDays = between(lead.a, lead.b);
    if (lny !== null && lny >= -12 && lny <= 2) leadDays = Math.max(leadDays, between(14, 60)); // Tết is booked early
    let created = pickup - leadDays * DAY - between(1, 10) * HOUR;
    if (created < v.join) created = v.join + between(1, 8) * HOUR;
    if (created > NOW) { t = ret; continue; } // nobody has booked this future slot yet: skip it

    const ci = pickCustomer(b);
    const c = cust[ci];
    firstSeen[ci] = Math.min(firstSeen[ci], created);

    const base = rentalPrice(m.priceList, pickup, days);
    let discount = 0;
    if (c.memberTier && created >= c.memberSince) discount = Math.round(base * (c.memberTier === 'VIP' ? 0.2 : 0.1));
    else if (days >= 7) discount = Math.round(base * 0.1);
    else if (c.corporate) discount = Math.round(base * 0.05);
    else if (rnd() < 0.07) discount = Math.min(500000, Math.round(base * 0.1));
    const total = base - discount;

    const cancelled = rnd() < CANCEL_RATE;
    let st;
    if (cancelled) st = 'CANCELLED';
    else if (ret <= NOW) st = 'COMPLETED';
    else if (pickup <= NOW) st = 'ONGOING';
    else if (pickup - NOW < 3 * DAY) st = rnd() < 0.7 ? 'CONTRACTED' : 'CONFIRMED';
    else st = rnd() < 0.35 ? 'PENDING' : 'CONFIRMED';
    status[st]++;

    const bookingId = new ObjectId();
    const updated = st === 'CANCELLED' ? Math.min(created + rnd() * Math.max(pickup - created, HOUR), NOW)
      : st === 'COMPLETED' ? ret + between(10, 90) * 60000 : st === 'ONGOING' ? pickup : created;
    add('Booking', {
      _id: bookingId, bookingCode: uniqueCode('BKG-', 8), customerId: c._id, vehicleId: vid, branchId: b._id,
      returnBranchId: null, pickupDate: new Date(pickup), returnDate: new Date(ret), status: st,
      baseAmount: base, discountAmount: discount, totalAmount: total,
      ...(st === 'CANCELLED' && { cancelReason: pick(CANCEL_REASONS) }),
      createdAt: new Date(created), updatedAt: new Date(updated),
    });
    nBookings++;

    if (st === 'COMPLETED') {
      let surcharge = 0;
      let notes = null;
      if (rnd() < 0.1) { const sc = weighted(SURCHARGES); surcharge = Math.round(between(sc.a, sc.b) / 10000) * 10000; notes = sc.n; }
      const invoiceTotal = total + surcharge;
      const issued = ret + between(10, 90) * 60000;
      const invoiceId = new ObjectId();
      add('Invoice', {
        _id: invoiceId, invoiceNo: uniqueCode('INV-', 8), bookingId, customerId: c._id, issueDate: new Date(issued),
        subtotal: base, surchargeTotal: surcharge, discountTotal: discount, depositApplied: 0, vatPercent: 0, vatAmount: 0,
        totalAmount: invoiceTotal, status: 'PAID', notes, createdAt: new Date(issued), updatedAt: new Date(issued),
      });
      const online = c.hasAccount ? rnd() < 0.55 : rnd() < 0.15;
      if (online && rnd() < 0.02) {
        add('Payment', { _id: new ObjectId(), invoiceId, paidAt: new Date(issued + 2 * 60000), method: 'STRIPE', amount: invoiceTotal, referenceNo: 'pi_' + alnum(24), note: 'Thẻ bị từ chối', status: 'FAILED', createdAt: new Date(issued + 2 * 60000) });
      }
      const paidAt = issued + between(3, 20) * 60000;
      add('Payment', {
        _id: new ObjectId(), invoiceId, paidAt: new Date(paidAt), method: online ? 'STRIPE' : 'CASH', amount: invoiceTotal,
        referenceNo: online ? 'pi_' + alnum(24) : null, status: 'SUCCESS', createdAt: new Date(paidAt),
      });
      spent[ci] += invoiceTotal;
      completed++;
      completedDays += days;
    }
    if (!cancelled) {
      if (st === 'ONGOING') vStatus = 'RENTED';
      t = ret + 2 * HOUR; // cleaning before the next customer
    } else {
      t = Math.max(t, pickup - DAY); // a cancelled booking frees the slot
    }
    if (nBookings % 100000 === 0) log(`bookings: ${nBookings}`);
  }

  const ageKm = Math.max(0, (new Date(v.join).getUTCFullYear() - v.year)) * between(8000, 15000);
  add('Vehicle', {
    _id: vid, name: m.name, vehicleType: m.vehicleType, licensePlate: '', model: m.model, year: v.year,
    color: weighted(COLORS).n, seatCount: m.seats, transmission: m.trans, fuelType: m.fuel,
    mileage: ageKm + completedDays * between(90, 160), status: vStatus, slug: '', viewCount: completed * between(3, 9),
    rating: completed ? Math.round((4.3 + rnd() * 0.7) * 10) / 10 : 0, reviewCount: Math.round(completed * 0.12),
    photos: m.photo ? [m.photo] : [], priceListId: m.priceList._id, overridePriceEnabled: false,
    categoryId: m.categoryId, branchId: b._id, brandId: m.brandId,
    createdAt: new Date(v.join), updatedAt: now,
  });
  const vdoc = buffers.Vehicle[buffers.Vehicle.length - 1];
  vdoc.licensePlate = plateFor(b.plate, m.vehicleType === 'Pickup');
  vdoc.slug = `${slugify(m.name)}-${slugify(vdoc.licensePlate)}`; // full plate: 51A-799.55 and 51K-799.55 both exist
}
flushAll();
log(`bookings done: ${nBookings} ${JSON.stringify(status)}`);

// ---------- customers + users ----------
const asciiName = (x) => slugify(x).replace(/-/g, '');
const tokens = (fullName, phone, email) => {
  const set = new Set(slugify(fullName).split('-').filter(Boolean));
  set.add(phone);
  set.add('84' + phone.slice(1));
  if (email) { set.add(email); set.add(email.split('@')[0]); }
  return [...set];
};
const usedEmails = new Set(); // User.email is unique
for (const c of cust) {
  const created = Number.isFinite(firstSeen[c.i]) ? firstSeen[c.i] - between(0, 30) * DAY : HISTORY_FROM + rnd() * (NOW - HISTORY_FROM);
  const [ho, , ...rest] = c.fullName.split(' ');
  const given = rest[rest.length - 1];
  let email = null;
  if (c.hasAccount || rnd() < 0.4) {
    do email = `${asciiName(given)}.${asciiName(ho)}${between(1, 9999)}@example.com`; while (usedEmails.has(email));
    usedEmails.add(email);
  }
  const age = between(21, 62);
  const born = Date.UTC(now.getUTCFullYear() - age, between(0, 11), between(1, 28));
  const licenceIssued = Math.max(born + 18 * 365 * DAY, Date.UTC(2005, 0, 1)) + rnd() * 8 * 365 * DAY;
  const bornYear = new Date(born).getUTCFullYear();
  const cccd = (CCCD[c.city] ?? '079') + (bornYear >= 2000 ? (c.g === 'M' ? '2' : '3') : c.g === 'M' ? '0' : '1') + String(bornYear % 100).padStart(2, '0') + String(between(0, 999999)).padStart(6, '0');
  const total = Math.round(spent[c.i]);
  const userId = c.hasAccount ? new ObjectId() : null;
  if (userId) {
    add('User', { _id: userId, email, password: '!load-test-no-login', name: c.fullName, role: 'CUSTOMER', isActive: true, createdAt: new Date(created), updatedAt: now });
  }
  add('Customer', {
    _id: c._id, fullName: c.fullName, phone: c.phone, email, address: `${between(1, 400)} ${pick(STREETS)}, ${c.city}`,
    dateOfBirth: new Date(born), gender: c.g === 'M' ? 'MALE' : 'FEMALE', isVerified: c.hasAccount ? rnd() < 0.85 : true,
    driverLicenseNo: String(between(10, 99)) + String(between(0, 9999999999)).padStart(10, '0'),
    driverLicenseExpiry: new Date(licenceIssued + 10 * 365 * DAY), nationalId: cccd, nationality: 'Việt Nam',
    loyaltyPoints: total, loyaltyTier: total > 50_000_000 ? 'VIP' : total > 20_000_000 ? 'GOLD' : total > 5_000_000 ? 'SILVER' : 'BASIC',
    membershipTier: c.memberTier ?? 'BASIC', membershipExpiresAt: c.memberTier ? new Date(c.memberUntil) : null,
    totalSpent: total, isCorporate: c.corporate,
    ...(c.corporate && { companyName: pick(COMPANIES), taxCode: String(between(100000000, 999999999)) + String(between(0, 9)), contactPerson: c.fullName, paymentTerms: pick(['NET_30', 'NET_30', 'NET_60']) }),
    creditLimit: c.corporate ? between(5, 30) * 10_000_000 : 0,
    userId, searchTokens: tokens(c.fullName, c.phone, email),
    createdAt: new Date(created), updatedAt: now,
  });
}
flushAll();
log(`customers: ${counts.Customer}, users: ${counts.User ?? 0}`);

const stats = db.stats(1024 * 1024);
log(`done. dataSize ${stats.dataSize.toFixed(0)} MB, storage ${stats.storageSize.toFixed(0)} MB, indexes ${stats.indexSize.toFixed(0)} MB`);
print(JSON.stringify({ counts, status, gapMean: GAP_MEAN, dataMB: stats.dataSize, indexMB: stats.indexSize, seconds: (Date.now() - t0) / 1000 }));
