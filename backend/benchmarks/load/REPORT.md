# Kiểm thử tải 1 triệu bản ghi — 15/12/2026

Máy dev (Windows 11, MongoDB 8 replica set trong Docker), backend bản build (`dist/`) chạy riêng ở cổng 3002
trên database tách biệt `rental_load` và Redis DB 1. Không đụng `rental_db`.
Mỗi truy vấn chạy tuần tự 5 lần (endpoint nặng 1–3 lần), số liệu là trung vị (p50) độ trễ HTTP, gồm cả đăng nhập-guard và serialize.

## Dữ liệu

| Collection | Số bản ghi |
|---|---|
| Booking | 1.000.000 (2023–2026; quá khứ COMPLETED/CANCELLED, tương lai PENDING/CONFIRMED/CONTRACTED) |
| User + Customer | 100.000 + 100.000 |
| Vehicle | 1.000 (rải đều 50 chi nhánh) |
| Branch | 50 |

Kích thước: dữ liệu 306 MB, trên đĩa 72 MB (nén WiredTiger). Index: 84 MB trước, 175 MB sau khi thêm.

## Tốc độ triển khai

| Bước | Thời gian |
|---|---|
| Nạp 1,2 triệu bản ghi (`seed-1m.js`, lô 5.000, nghỉ 60 ms/lô) | 58 s — booking 21.000 dòng/s |
| `prisma db push` trên DB gần rỗng | 3,0 s (11,5 s gồm khởi động CLI) |
| `prisma db push` thêm 14 index trên 1 triệu booking | **16,0 s** (20,5 s gồm CLI) |
| `prisma db push` thêm 14 index trên DB dev (vài chục bản ghi) | 1,9 s |

MongoDB build index online, nên triển khai không cần downtime; ghi vẫn chạy trong lúc build.

## Tốc độ truy vấn (p50)

| Truy vấn | Chưa index | Có index | Có index + sửa query | Nhanh hơn |
|---|---|---|---|---|
| bookings trang 1 | 985 ms | 463 ms | 52 ms | 18.9× |
| bookings trang 2.500 (skip sâu) | 1154 ms | 464 ms | 67 ms | 17.2× |
| bookings lọc status=PENDING | 1204 ms | 96 ms | 52 ms | 23.2× |
| bookings tìm theo mã | 3942 ms | 1864 ms | 45 ms | 87.6× |
| bookings theo khách hàng | 881 ms | 49 ms | 46 ms | 19.2× |
| bookings theo xe | 826 ms | 86 ms | 55 ms | 15.0× |
| bookings lọc chi nhánh | 844 ms | 194 ms | 94 ms | 9.0× |
| bookings dashboard (100 dòng) | 785 ms | 512 ms | 119 ms | 6.6× |
| lịch trống của xe (`/bookings/cars/:id`, public) | 727 ms | 12 ms | 9 ms | 80.8× |
| `/bookings/branch/:id` | **quá 120 s, không xong** | 613 ms | 599 ms (200 dòng/trang) | — |
| customers trang 1 | 100 ms | 55 ms | 61 ms | 1.6× |
| customers tìm tên | 778 ms | 1918 ms | 1242 ms | 0.6× |
| customers tìm SĐT | 815 ms | 1288 ms | 1255 ms | 0.6× |
| users trang 1 | 98 ms | 66 ms | 54 ms | 1.8× |

Kết quả thô: `results/1m-no-index.json`, `results/1m-indexed.json`, `results/1m-indexed-fixed.json`.

## Phát hiện và đã sửa

1. **Gần như không có index.** Chỉ `MembershipOrder` có `@@index`. Mọi danh sách sort theo `createdAt` đều quét toàn bộ.
   Đã thêm 14 index: Booking (6), Customer, User, AuditLog (2), Notification, Invoice (2).
2. **`GET /bookings/branch/:id` không phân trang.** Một chi nhánh có ~20.000 booking × 9 quan hệ; Prisma nạp quan hệ bằng một
   `$expr/$or` 20.000 nhánh mà Mongo không dừng được ngay cả khi `killOp` (chạy tiếp ~2 phút, chiếm 1 nhân CPU).
   Đã thêm `page`, `limit` (mặc định 200, tối đa 500) và `status` (danh sách, phân tách dấu phẩy). Frontend nhân viên:
   modal bàn giao lọc `CONTRACTED`, modal nhận xe lọc `ONGOING` ngay ở server.
3. **Prisma + MongoDB không dùng index cho `contains`/`startsWith`.** Chúng thành `$regexMatch` trong `$expr`.
   Tìm mã booking đổi sang so sánh khoảng (`gte`/`lt`) trên mã viết hoa: dùng được unique index.
   Lưu ý hành vi: giờ là **tìm theo tiền tố** (`BKG-D71`, không phân biệt hoa thường), không còn tìm chuỗi con giữa mã.
4. **`count()` không điều kiện quét cả collection** (~0,5 s ở 1 triệu). Khi không lọc, dùng lệnh `count` của Mongo (đọc metadata).

## Đợt 2: tìm khách hàng và dashboard

**Tìm khách hàng.** Mỗi khách lưu `searchTokens`: các từ của tên (viết thường, bỏ dấu, đ → d), số điện thoại
(cả dạng `09…` và `849…`), email và phần trước `@`, có index multikey. Mỗi từ gõ vào phải là phần đầu của một token
(regex neo `^`, dùng được index). Vì vậy gõ "nguyen", "tran linh", "0912", "an@" đều ra; không còn tìm chuỗi con ở giữa.
Token được ghi khi đăng ký, khi admin tạo khách và khi sửa tên/SĐT/email. Dữ liệu cũ cần chạy migration
`scripts/backfill-customer-search.ts`, mất 19 s cho 100.000 khách; thêm index mất 3 s.

**Dashboard.** Endpoint mới `GET /dashboard/stats` (chỉ ADMIN) đếm trong database bằng lệnh `count` theo index,
gom theo tháng ở giờ Việt Nam, cache Redis 60 s. Trang dashboard trước đây đếm 100 dòng đầu ở trình duyệt nên sai
khi nhiều dữ liệu. Đã đối chiếu với số đếm trực tiếp trong Mongo trên 1 triệu booking: khớp từng con số.

| Truy vấn (p50) | Trước | Sau |
|---|---|---|
| customers tìm tên "Minh Nam" | 778–1918 ms | 50 ms |
| customers tìm "nguyen" (khớp ~10.000 khách) | — | 297 ms |
| customers tìm "Trần Linh" | — | 72 ms |
| customers tìm đầu SĐT | 815–1288 ms | 20–43 ms |
| customers tìm email | — | 29 ms |
| dashboard (lần tính đầu / có cache) | số liệu sai | 245 ms / 16 ms |

Kết quả thô: `results/1m-search-dashboard.json`.

## Đợt 3: các lỗi phát hiện trong lúc đo

- **Khách không có tài khoản.** `Customer.userId` từng là unique nhưng không sparse: MongoDB coi mọi khách chưa có
  tài khoản là `userId = null`, nên cả hệ thống chỉ lưu được một khách vãng lai hay một khách để lại thông tin.
  Prisma 5 không hỗ trợ index partial, còn `db push` xoá index tạo tay. Vì vậy quan hệ User–Customer đổi thành
  1-nhiều trong schema (`User.customers`), `userId` chỉ còn index thường, và quy tắc "mỗi tài khoản tối đa một hồ sơ"
  được kiểm tra trong `CustomerService.create`. Đã thử tạo nhiều khách không tài khoản trên DB dev và DB 1 triệu: đều 201.
- **Danh sách xe công khai.** Lọc "đủ giấy tờ" giờ nằm trong truy vấn, trước khi phân trang, nên `total` và số trang đúng.
  Thêm, sửa, xoá giấy tờ xe sẽ xoá cache danh sách xe. Dashboard dùng chung hàm này.
- **Trang khách hàng của nhân viên.** Endpoint mới `GET /customers/branch/:branchId` gom booking theo khách trong DB
  (số đơn, tổng chi, lần đặt gần nhất) và có phân trang. Trên 1 triệu booking: 21.411 khách của một chi nhánh, 192 ms
  mỗi trang, khớp số đếm trực tiếp. Trang nhân viên hiển thị tổng thật và có nút "Xem thêm".
- **Id sai định dạng** (`/vehicles/abc`…) trả 400 thay vì 500 ở mọi endpoint (lỗi Prisma P2023 được xử lý trong
  bộ lọc lỗi dùng chung).

## Đợt 4: dữ liệu thực tế

`seed-1m.js` được viết lại để dữ liệu giống một công ty cho thuê xe thật, thay cho dữ liệu ngẫu nhiên đều:

| Bảng | Số lượng | Đặc điểm |
|---|---|---|
| Branch | 50 | thành phố thật (tên tỉnh sau sáp nhập 2025), tọa độ, số máy bàn theo mã vùng |
| Vehicle | 4.790 | 34 mẫu xe phổ biến ở VN, đời xe đúng năm mẫu xe được bán, biển số theo tỉnh (bán tải seri C) |
| Customer / User | 200.000 / 141.071 | họ tên theo tỷ lệ họ phổ biến, đầu số nhà mạng, CCCD, ~30% khách vãng lai không tài khoản |
| Booking | 994.742 | mỗi xe một lịch, không chồng lịch; Tết, 30/4, 2/9, hè đông; thứ Sáu đông nhất; giá theo bảng giá, ngày lễ/cuối tuần |
| Invoice / Payment | 865.290 / 873.134 | mỗi đơn hoàn thành có hóa đơn, ~10% có phụ phí, thanh toán Stripe/tiền mặt, ~2% thẻ bị từ chối lần đầu |

Kiểm tra: 0 lượt chồng lịch trên 55.883 booking của 300 xe ngẫu nhiên; khách theo phân bố lũy thừa
(28.819 khách đặt 1 lần, 103 khách doanh nghiệp đặt trên 200 lần); doanh thu tăng theo đội xe
(2023: 477 tỷ, 2026: 1.098 tỷ). Seed mất 8 phút 12 giây.

Kết quả đo (`results/realistic-1m.json`) gần như giống dữ liệu cũ, trừ hai chỗ dữ liệu thật làm lộ ra:

- **Tìm khách "nguyen": 297 ms → 1.768 ms.** 38% người Việt họ Nguyễn, nên từ khóa khớp ~76.000 khách
  thay vì ~10% như dữ liệu ngẫu nhiên; truy vấn đếm và sắp xếp toàn bộ số khớp trước khi lấy 20 dòng.
- **Dashboard lần đầu: 245 ms → 7.858 ms.** Dữ liệu cũ gần như không có Payment; giờ có 873.000 thanh toán,
  và cache chỉ giữ 60 giây, nên cứ mỗi phút một người quản trị phải chờ gần 8 giây.

Đã sửa (`results/realistic-1m-fixed.json`):

| Truy vấn | Trước | Sau | Cách sửa |
|---|---|---|---|
| Tìm khách "nguyen" | 1.768 ms | 86 ms | Tách `$facet` thành 2 truy vấn song song: lấy trang (planner đi theo index `createdAt` và dừng sau 20 dòng, 2 ms) và đếm (chỉ đọc index, ~50 ms). `$facet` buộc Mongo nạp và sắp xếp cả 78.880 kết quả. |
| Dashboard lần đầu | 7.858 ms | 783 ms | Index `Payment(status, paidAt, amount)` để tổng doanh thu đọc thẳng trên index (2,9 s → 0,55 s); thay `prisma.payment.aggregate` bằng pipeline thô để dùng được index đó. |
| Dashboard các lần sau | chờ lại mỗi 60 s | 13–22 ms | Stale-while-revalidate: kết quả cũ hơn 60 s vẫn được trả ngay, một request (khóa Redis `SET NX`) tính lại ở nền. Chỉ lần đầu sau khi khởi động mới phải chờ. |

## Chạy lại

Từ `backend/` (Git Bash cần `MSYS_NO_PATHCONV=1` cho `docker cp`/`docker exec`):

```powershell
docker cp benchmarks/load/copy-base.js rental-mongo-rs:/tmp/copy-base.js
docker cp benchmarks/load/seed-1m.js rental-mongo-rs:/tmp/seed-1m.js
docker exec rental-mongo-rs mongosh --quiet "mongodb://localhost:27018/rental_db?directConnection=true" /tmp/copy-base.js
$env:DATABASE_URL="mongodb://localhost:27018/rental_load?replicaSet=rs0&directConnection=true"; npx prisma db push --skip-generate
docker exec rental-mongo-rs mongosh --quiet "mongodb://localhost:27018/rental_load?directConnection=true" /tmp/seed-1m.js
```

Build backend (`pnpm --filter rental-backend build`), chạy `node benchmarks/load/start-load-backend.cjs` (cổng 3002), rồi:

```powershell
node benchmarks/load/query-bench.mjs --base http://localhost:3002/api --label <tên> --runs 5
```

Xoá dữ liệu tải: `docker exec rental-mongo-rs mongosh --quiet "mongodb://localhost:27018/rental_load?directConnection=true" --eval "db.dropDatabase()"`.
