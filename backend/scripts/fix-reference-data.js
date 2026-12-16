// Corrects the dev reference data so it matches reality. Idempotent; run with mongosh:
//   docker cp backend/scripts/fix-reference-data.js rental-mongo-rs:/tmp/fix-reference-data.js
//   docker exec rental-mongo-rs mongosh --quiet "mongodb://localhost:27018/rental_db?directConnection=true" /tmp/fix-reference-data.js
//
// - Branch addresses use the post-1/7/2025 format (no district level) and carry coordinates for the map.
//   "26 Đường Láng, Cầu Giấy" was wrong: Đường Láng is in Đống Đa.
// - "Xe 7 Chỗ (SUV)" held 5-seat cars (CX-5, VF8): renamed to cover SUV and MPV, 5–7 seats.
// - Price lists get descriptions, and MPV 7 chỗ gets its own list (Xpander/Innova rent for ~900k, not SUV prices).
// - Brands that the realistic fleet uses are added; logo paths that point to missing files are cleared.

const now = new Date();

const branches = [
  { code: 'CN-Q1', address: '123 Nguyễn Huệ, Phường Sài Gòn, TP. Hồ Chí Minh', city: 'Hồ Chí Minh', latitude: 10.7741, longitude: 106.7036 },
  { code: 'CN-HN', address: '88 Trần Thái Tông, Phường Cầu Giấy, Hà Nội', city: 'Hà Nội', latitude: 21.0334, longitude: 105.7904 },
  { code: 'CN-DN', address: '50 Bạch Đằng, Phường Hải Châu, Đà Nẵng', city: 'Đà Nẵng', latitude: 16.0717, longitude: 108.2244 },
];
for (const b of branches) {
  db.Branch.updateOne(
    { code: b.code },
    { $set: { address: b.address, city: b.city, country: 'Việt Nam', latitude: b.latitude, longitude: b.longitude, businessHours: '07:00 – 21:00, tất cả các ngày', updatedAt: now } },
  );
}

db.VehicleCategory.updateOne(
  { code: 'SUV' },
  { $set: { name: 'SUV / MPV (5–7 chỗ)', description: 'Xe gầm cao 5–7 chỗ: SUV cho đường dài, MPV 7 chỗ cho gia đình và nhóm bạn.', updatedAt: now } },
);

const priceLists = [
  { name: 'Bảng giá Sedan phổ thông', description: 'Sedan hạng B như Vios, Accent, City. Tiết kiệm xăng, dễ lái trong phố.' },
  { name: 'Bảng giá Sedan cao cấp', description: 'Sedan hạng D như Camry, Mazda6, Lux A2.0. Rộng, êm, hợp công tác.' },
  { name: 'Bảng giá SUV gia đình', description: 'SUV 5–7 chỗ như CX-5, Santa Fe, Fortuner, VF8. Gầm cao, đi tỉnh thoải mái.' },
  { name: 'Bảng giá Xe Sang', description: 'Mercedes, BMW, Lexus. Dành cho sự kiện, đón khách quan trọng.' },
  { name: 'Bảng giá Xe Bán Tải', description: 'Ranger, Hilux, Triton. Thùng sau chở đồ, hợp đi phượt và công trình.' },
];
for (const p of priceLists) db.PriceList.updateOne({ name: p.name }, { $set: { description: p.description, updatedAt: now } });

if (!db.PriceList.findOne({ name: 'Bảng giá MPV 7 chỗ' })) {
  db.PriceList.insertOne({
    name: 'Bảng giá MPV 7 chỗ', description: 'MPV 7 chỗ như Xpander, Innova Cross, Veloz. Chở cả gia đình với giá vừa phải.',
    currency: 'VND', dailyRate: 900000, hourlyRate: 90000, weekendRate: 1100000, holidayRate: 1350000,
    isActive: true, createdAt: now, updatedAt: now,
  });
}

const brands = [
  ['Honda', 'honda', 'Nhật Bản'], ['Kia', 'kia', 'Hàn Quốc'], ['Mitsubishi', 'mitsubishi', 'Nhật Bản'],
  ['Nissan', 'nissan', 'Nhật Bản'], ['Lexus', 'lexus', 'Nhật Bản'], ['Suzuki', 'suzuki', 'Nhật Bản'],
];
for (const [name, slug, country] of brands) {
  db.VehicleBrand.updateOne({ slug }, { $setOnInsert: { name, slug, country, status: true, createdAt: now }, $set: { updatedAt: now } }, { upsert: true });
}
// No /brands folder exists in the frontend, so every logo path was a broken image.
db.VehicleBrand.updateMany({ logoUrl: /^\/brands\// }, { $set: { logoUrl: null } });

print(JSON.stringify({
  branches: db.Branch.countDocuments({ latitude: { $ne: null } }),
  priceLists: db.PriceList.countDocuments(),
  brands: db.VehicleBrand.countDocuments(),
  category: db.VehicleCategory.findOne({ code: 'SUV' }).name,
}));
