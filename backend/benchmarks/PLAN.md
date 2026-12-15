# Plan: refactor + benchmark backend rental-lv

Mục tiêu: có **số liệu đo được** để so sánh backend hiện tại (NestJS + Prisma + MongoDB) với các phương án refactor:
đổi CSDL, đổi stack backend, rồi kết hợp cả hai, trên **cùng API contract, cùng dữ liệu, cùng điều kiện tải**.
Frontend Next.js giữ nguyên; backend nào cũng phải chạy được với nó.

Nguồn: kết quả đo trong repo này (Giai đoạn 0) + ý tưởng "Polyglot Backend Benchmark" từ cuộc trò chuyện ChatGPT
(đã lược phần không liên quan, ví dụ xoá contributor trên GitHub).

---

## Giai đoạn 0 — Baseline hiện tại ✅ (đã làm 2026-12-15)

Công cụ trong `backend/benchmarks/`:

| File | Việc |
|---|---|
| `seed-test-accounts.ts` | Tạo tài khoản USER, CUSTOMER (ADMIN, EMPLOYEE có sẵn từ `check-and-seed.ts`) |
| `endpoints.mjs` | Danh mục ~52 route GET + login, kèm guard mà code đang khai báo |
| `access-matrix.mjs` | Gọi mọi route bằng ANON/ADMIN/EMPLOYEE/USER/CUSTOMER, so status với guard |
| `bench.mjs` | Đo RPS, p50/p95/p99, lỗi, bytes cho từng route theo `--role` |
| `compare.mjs` | So 2 file kết quả, đánh dấu chậm đi > ±10% (exit 1 nếu có regression) |

Kết quả nằm trong `results/` (`*_access.*`, `*_baseline_<ROLE>.*`). Đo ở **tải nhẹ** (4 kết nối, 3s/route) do máy dev
đang bị reset đột ngột — chỉ dùng để so tương đối trên cùng máy, chưa phải số liệu "công bằng" (xem Giai đoạn 1).

### Phát hiện từ baseline (nên xử lý trong lần refactor)

**Hiệu năng**
- ✅ **Đã sửa:** `GET /vehicles/branch/:id` p50 ≈ 2,3s khi chịu tải (gọi lẻ ~30ms). Nguyên nhân: `GET /vehicles/:id` và
  `/vehicles/slug/:slug` ghi `viewCount` kiểu fire-and-forget → hàng trăm update dồn vào cùng 1 document, làm chậm cả các
  request đọc phía sau. Nay đếm view trong Redis (`VehicleViewCounterService`, hash `vehicle-views:pending`) và ghi xuống
  Mongo mỗi 30s, mỗi xe một lệnh. Kết quả (`results/compare_baseline_vs_after-step1_ADMIN.md`):

  | Route | p50 trước → sau | RPS trước → sau |
  |---|---|---|
  | `vehicles.byBranch` | 2340 → 12,8 ms | 1,7 → 311 |
  | `vehicles.byId` | 95 → 13,5 ms | 33 → 296 |
  | `vehicles.bySlug` | 13,1 → 1,2 ms | 283 → 2753 |
  | `branches.list` | 20,4 → 6,3 ms (p95 119 → 8,4) | 54 → 619 |

  Đánh đổi: `viewCount` trong DB trễ tối đa 30s.
- ⚠ **Nhiễu đo trên laptop dev:** ở cùng lần so sánh đó, các route không hề bị sửa (brands, categories, blog…) dao động tới ~2×
  giữa các lần chạy với cùng code (CPU giảm xung, VM của Docker). Vì vậy `compare.mjs` báo "REGRESSION" hàng loạt trên máy này là
  nhiễu, không phải lỗi. Chỉ tin chênh lệch lớn hơn nhiều so với 2×, cho tới khi làm Giai đoạn 1 (chạy nhiều lần, lấy median, máy cố định).
  `auditLogs.list` chậm hơn ~5× là thật: bảng tăng từ 75 lên ~26k dòng do benchmark các role không phải ADMIN.
- `GET /vehicles/:id` vẫn `include` cả `bookings`, `reviews`, `maintenances` không giới hạn → sẽ tệ dần theo dữ liệu.
- `POST /auth/login` ~11–15 rps, p50 260–360ms: bcrypt cost 10 chạy trên event loop. Bình thường, nhưng là điểm nghẽn CPU khi tải cao.

**Đúng/sai chức năng**
- ✅ **Đã sửa:** `/settings` và `/settings/public` trả 404 với mọi role vì `SettingsModule` chưa được import vào `app.module.ts`
  (frontend có gọi `/settings/public`). Nay access matrix: 0 fail; `/settings` chỉ ADMIN đọc được, `/settings/public` chỉ trả
  các key trong danh sách public (không có SMTP/API key).

**Bảo mật (FINDING trong access matrix)**
- Không có guard nhưng chứa dữ liệu nghiệp vụ: `audit-logs`, `deposit`, `deposit-details`, `handover`, `return-report`,
  `maintenance`, `vehicle-documents` → ai cũng đọc được, kể cả chưa đăng nhập.
- Chỉ có `JwtAuthGuard` nên **khách hàng nào cũng đọc được toàn bộ**: `customers`, `employees`, `bookings`, `contracts`,
  `billing/*`, `tenants`.
- `RateLimitGuard` lấy IP từ header `X-Forwarded-For` do client gửi → giả header là vượt rate limit
  (script benchmark đang dùng đúng cách này để không bị 429).

---

## Giai đoạn 0b — Sửa phân quyền, tính tiền, race condition ✅ (2026-12-15)

Kiểm tra: `node benchmarks/access-matrix.mjs` → 0 fail, 0 finding (trước: 42 finding) · `node benchmarks/flow-test.mjs` → 47/47 check pass.

**Phân quyền**
- Decorator gọn `@Authenticated() / @Staff() / @AdminOnly()` (`src/common/access/decorators.ts`) + `AccessService` kiểm tra chủ sở hữu.
- Khoá lại: audit-logs, tenants, create-employee (ADMIN); deposit, deposit-details, handover, return-report, maintenance, contracts, chat admin, billing ghi (staff); ghi catalogue (brands, categories, price-lists, promotions, pages, blog, subscription-plans) → ADMIN.
- Khách chỉ thấy booking / hoá đơn / thông báo / hồ sơ của mình; đặt xe luôn cho chính mình, không tự đặt `discountAmount`; review chỉ cho booking COMPLETED của mình.
- Nâng hạng thành viên (`PATCH /customers/:id/membership`) chỉ còn staff (trước đây khách tự nâng miễn phí).
- Hash mật khẩu bị gỡ khỏi mọi response (interceptor). Bỏ JWT secret mặc định (thiếu → không khởi động), token có `type` (reset) không dùng làm access token, không log reset token, create-employee bỏ mật khẩu cứng "123456".

**Tính tiền**
- Hoá đơn tính ở server: subtotal = booking.baseAmount, giảm giá trừ 1 lần (trước bị trừ 2 lần ở return-report), có VAT, trạng thái UNPAID/PARTIAL/PAID chỉ tính payment SUCCESS.
- Cọc: áp vào hoá đơn đi qua sổ cọc (`usedAmount`), không còn "vừa trừ hoá đơn vừa hoàn được".
- Return-report nộp lại thay phụ phí cũ thay vì nhân đôi; tất cả trong 1 transaction.
- Giá dùng `overrideDailyRate` của xe khi bật; tối thiểu 1 ngày; sửa booking thì tính lại giá.
- Stripe: số tiền lấy theo số còn nợ, VND không nhân 100 khi refund, webhook idempotent, refund ghi lại thành payment âm.

**Race condition**
- Đặt xe: transaction + ghi vào document xe → 2 người đặt cùng lúc chỉ 1 thành công (kể cả khi Redis chết). Thêm CONTRACTED vào trạng thái chiếm xe; trả 10:00 thì đặt 10:00 được.
- Khuyến mãi, hoàn cọc, thanh toán, điểm loyalty, đổi trạng thái booking, auto-cancel: cập nhật có điều kiện, không vượt giới hạn.
- Lỗi Prisma P2002/P2025/P2034 → 409/404 thay vì 500.

**Hiệu năng**
- 33 module tự tạo `PrismaService` riêng → 33 pool kết nối Mongo. Giờ dùng 1 client chung; AuditLogService cũng thành global.
- Bỏ các `count` thừa ở list theo chi nhánh; notification đặt xe ghi 1 lần (`createMany`); rating review tính bằng aggregate.

**Còn để ngỏ (cần quyết định nghiệp vụ)**
- Chưa có endpoint đặt lại mật khẩu dùng reset token; email gửi token cũng chưa làm.
- `vehicle-documents` GET vẫn public vì trang chi tiết xe dùng.
- RateLimitGuard tin header `X-Forwarded-For` của client → dễ lách; cần `trust proxy` đúng khi deploy.


## Giai đoạn 0c — Thanh toán gói thành viên ✅ (2026-12-15)

- Tách 2 khái niệm: `membershipTier` + `membershipExpiresAt` = gói trả phí (BASIC/PREMIUM/VIP, có hạn); `loyaltyTier` = hạng tích điểm (BASIC/SILVER/GOLD/VIP), tính từ điểm. Script dữ liệu: `prisma/migrate-membership.ts`.
- Model `MembershipOrder` (PENDING → PAID/CANCELLED). Giá do server tính (PREMIUM 299k, VIP 599k / tháng; 1/3/6/12 tháng).
- API `/membership`: `plans` (public), `me`, `checkout` (STRIPE hoặc CASH), `orders`, `orders/:id/confirm` (staff, tiền mặt), `orders/:id/cancel`.
- Thẻ: PaymentIntent `metadata.kind=membership`, kích hoạt qua webhook (idempotent). Key Stripe placeholder = coi như chưa cấu hình → báo lỗi rõ ràng.
- Gia hạn cùng gói thì cộng nối vào hạn cũ; nâng gói thì tính từ hôm nay; không mua gói thấp hơn khi gói cao còn hạn. Quét hết hạn mỗi giờ → BASIC.
- Đặt xe: giảm theo gói (10%/20%), lấy mức lợi hơn giữa giảm gói và mã khuyến mãi (không cộng dồn); mã chỉ bị trừ lượt khi thực sự được dùng.
- Test: `node benchmarks/membership-test.mjs` (23 kiểm tra).
- Chưa làm: x2 điểm, ưu tiên đặt xe, giao xe miễn phí (mới là quyền lợi ghi trên gói).

## Giai đoạn 1 — Làm benchmark "công bằng" và lặp lại được

- [ ] Chạy backend ở **production mode** (`pnpm build && node dist/main.js`), không dùng `nest start --watch`.
- [ ] Đóng gói mỗi backend + DB bằng Docker Compose, **giới hạn tài nguyên giống nhau** (ví dụ 2 vCPU / 2 GB RAM mỗi backend;
      DB cũng cố định).
- [ ] Chuyển tải chính sang **k6** với `constant-arrival-rate` (cố định số request/giây đầu vào), theo dõi
      `dropped_iterations` và error rate — không chỉ nhìn RPS. Giữ `bench.mjs` làm smoke/benchmark nhanh.
- [ ] Warm-up trước khi đo; mỗi kịch bản chạy **3–5 lần**, lấy median.
- [ ] Ghi đủ cấu hình concurrency: số Node worker/cluster; với Rails là Puma workers × threads.
- [ ] Thu thêm metric ngoài latency: CPU, RAM idle/peak (`docker stats` hoặc Prometheus + Grafana), kích thước image,
      thời gian khởi động, số query DB/request.
- [ ] Tắt/cấu hình rate limiter cho môi trường benchmark bằng biến môi trường (thay vì giả `X-Forwarded-For`).
- [ ] Tách các GET có side-effect (viewCount) khỏi benchmark đọc, hoặc đưa vào kịch bản ghi riêng.
- [ ] Không chạy tải nặng trên laptop dev đang không ổn định — dùng VM/cloud (2 vCPU/2 GB mỗi service) cho số liệu chính thức.

## Giai đoạn 2 — Dữ liệu lớn (≥ 1 triệu dòng)

Với ~22 xe và vài user, mọi query đều nhanh; muốn thấy khác biệt giữa DB/stack thì dữ liệu phải lớn.

- [ ] Viết generator dữ liệu **xác định** (seed cố định, ví dụ faker với seed) để mọi backend/DB nạp **đúng cùng bộ dữ liệu**.
- [ ] Quy mô gợi ý: ~10k xe, ~200k khách hàng, **≥1 triệu booking**, ≥1 triệu review, vài triệu audit log, invoice/payment tương ứng.
- [ ] Xuất dữ liệu ra định dạng trung lập (JSON Lines/CSV) → loader riêng cho MongoDB và PostgreSQL.
- [ ] Ghi lại index đang có; benchmark cả "index mặc định" và "đã tối ưu index".

## Giai đoạn 3 — Kịch bản benchmark (thay vì chỉ list GET)

| Kịch bản | Đo cái gì | Route trong repo |
|---|---|---|
| Authentication | JWT, bcrypt | `POST /auth/login`, `GET /auth/me` |
| Search & pagination | Query + index | `GET /vehicles?…`, `/bookings`, `/reviews` (thêm phân trang nếu chưa có) |
| Quan hệ phức tạp | ORM, N+1 | `GET /vehicles/:id`, `/billing/invoices`, `/contracts/branch/:id` |
| Booking | Transaction | Booking → Contract → Deposit |
| **Đặt xe đồng thời** | Race condition, locking | Nhiều client đặt cùng 1 xe cùng khung giờ → chỉ 1 thành công |
| Cached query | Redis | Danh mục xe, bảng giá |
| Background jobs | Throughput hàng đợi | Bull (email/notification) |
| Upload file | I/O | `POST /upload/file` |
| WebSocket | Số kết nối đồng thời | Chat gateway (socket.io + Redis adapter) |
| Báo cáo | CPU/RAM | Xuất PDF hoá đơn (pdfkit), thống kê |

Kịch bản ghi (booking, upload…) phải chạy trên DB reset trước mỗi lần chạy.

## Giai đoạn 4 — Đổi CSDL, giữ NestJS

- [ ] **NestJS + MongoDB** (hiện tại) — baseline chính thức sau Giai đoạn 1–2.
- [ ] **NestJS + PostgreSQL**: chuyển `schema.prisma` sang `provider = "postgresql"` (bỏ `@db.ObjectId`, `@map("_id")`,
      đổi các mảng/embedded field), thêm migration, sửa các chỗ query đặc thù Mongo.
- [ ] Chạy cùng bộ test (contract + access matrix) để chắc hành vi API không đổi, rồi so bằng `compare.mjs`/k6.

## Giai đoạn 5 — Stack backend mới, chạy với cả 2 CSDL

- [ ] Chốt **API contract**: xuất OpenAPI từ Swagger hiện có (`/docs-json`) → `contracts/openapi.yaml`.
- [ ] Viết **contract test** dùng chung (chạy được với mọi backend).
- [ ] Backend mới (đề xuất: **Ruby on Rails API-only**; Go là phần mở rộng sau):
      Rails + PostgreSQL (Active Record) và Rails + MongoDB (Mongoid). Viết theo kiểu Rails (Convention over Configuration,
      service object, Pundit cho phân quyền, Active Job/Solid Queue), không bê nguyên kiến trúc NestJS sang.
- [ ] Sửa luôn các lỗi phân quyền ở trên trong contract (backend mới phải trả 401/403 đúng), để so sánh không bị lệch.

## Giai đoạn 6 — Báo cáo

Bảng tổng hợp cho từng tổ hợp (NestJS+Mongo, NestJS+Postgres, Rails+Postgres, Rails+Mongo):

| Metric | NestJS + Mongo | NestJS + Postgres | Rails + Postgres | Rails + Mongo |
|---|---|---|---|---|
| Requests/s (ở arrival rate cố định) | | | | |
| Latency p50 / p95 / p99 | | | | |
| Error rate, dropped iterations | | | | |
| CPU, RAM idle / peak | | | | |
| Docker image size, startup time | | | | |
| DB queries / request | | | | |
| Thời gian phát triển | | | | |

Kèm cấu hình máy, phiên bản, commit, và link tới file kết quả thô trong `benchmarks/results/`.

---

## Thứ tự đề xuất

1. ✅ Sửa các lỗi nhỏ đã thấy (SettingsModule, viewCount). Còn lại: lỗ hổng phân quyền ở trên.
2. Giai đoạn 1 + 2 (công bằng + dữ liệu lớn) — nếu không có bước này thì mọi so sánh sau đều không đáng tin.
3. Giai đoạn 4 (đổi DB) trước Giai đoạn 5 (đổi stack): ít biến số hơn, học được nhiều về query/index.
4. Giai đoạn 5, rồi báo cáo.
