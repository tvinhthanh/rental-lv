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

## Phát hiện chưa sửa

- **Tìm khách hàng vẫn ~1,2 s** ở 100.000 khách, và chậm hơn so với chưa index vì planner đi theo index `createdAt` rồi đọc
  từng document để so regex. Tìm chuỗi con không phân biệt hoa thường không index được. Hướng sửa: SĐT/email tìm theo tiền tố
  (khoảng, như mã booking), tên dùng trường chuẩn hoá không dấu + text index, hoặc Atlas Search.
- **`Customer.userId` là unique nhưng không sparse**: cả hệ thống chỉ chứa được **một** khách không có tài khoản
  (`userId = null`). Khách thứ hai tạo tại quầy không tài khoản sẽ lỗi E11000. Cần index partial/sparse
  (Prisma chưa hỗ trợ trực tiếp cho MongoDB; tạo tay hoặc bắt buộc mỗi khách có User).
- **Dashboard admin tính số liệu từ 100 booking đầu tiên** (`limit: 100`) rồi đếm trạng thái phía client:
  "Hoàn thành: X (Y%)" sai khi có hơn 100 đơn. Cần endpoint thống kê dùng aggregate ở server.
- **Trang khách hàng của nhân viên** suy ra danh sách khách từ booking của chi nhánh; giờ dựa trên 500 booking mới nhất.
  Nên dùng endpoint khách hàng lọc theo chi nhánh.
- `GET /bookings/cars/:id` với id không hợp lệ trả 500 thay vì 400.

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
