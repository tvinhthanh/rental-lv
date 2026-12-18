# Rà soát lỗi nghiệp vụ: khuyến mãi, hội viên, điểm thưởng, bảng giá, quy tắc giá, phân khúc, marketing

Ngày rà soát: 17/12/2026. Phạm vi: `backend/src/modules` promotion, membership, subscription-plan, loyalty-program, loyalty-transaction, pricing-rule, price-list, customer-segment, marketing-campaign, phần giá trong `booking.service.ts` (`calcPrice`, khuyến mãi, giảm giá hội viên), phần giảm giá trong billing, cùng các màn hình frontend gọi tới.

**Cách kiểm tra**
- Đọc code các module trên và màn hình đặt xe phía khách (`frontends/app/(user-group)/user/bookings/[slug]/page.tsx`).
- Các lỗi **[Đã xác nhận API]** được tái hiện trên backend local bằng `admin@rental.com`, `employee1@rental.com`, `customer1@rental.com`. Dữ liệu test: 4 khuyến mãi, 1 khách hàng test, 2 booking (ghi chú `[AUDIT-TEST]`), 2 đơn hội viên, 3 giao dịch điểm, 1 bảng giá, 1 quy tắc giá. **Tất cả đã xóa và kiểm tra lại còn 0 bản ghi**; chỉ còn các dòng nhật ký audit. Không đụng vào bản ghi thật nào (điểm, hạng của `customer1` không bị đổi; mọi thao tác điểm/hội viên làm trên khách test riêng).
- Các lỗi **[Đọc code]** chưa tái hiện bằng API (cần Stripe, gửi email thật, hoặc là thiếu nghiệp vụ).

**Phần đã làm tốt** (không phải lỗi): giảm giá luôn bị chặn ≤ giá gốc (booking và hóa đơn); khuyến mãi không cộng dồn với giảm giá hội viên khi tạo đơn; trừ lượt khuyến mãi có điều kiện `usedCount` nên không vượt `usageLimit` khi đặt đồng thời, và được trả lại khi hủy; giá gói hội viên tính ở server; webhook kích hoạt gói idempotent; khách không tự đặt `discountAmount`, không sửa được điểm/hạng/gói qua `PUT /customers/:id` (ValidationPipe `whitelist`); chỉ admin tạo/sửa khuyến mãi, bảng giá, quy tắc giá, chương trình điểm; trừ điểm có điều kiện số dư nên không âm khi đổi đồng thời; `discountPercent` bị chặn 0–100.

---

## Tóm tắt

| # | Lỗi | Mức độ | Xác nhận |
|---|-----|--------|----------|
| 1 | Gỡ khuyến mãi khỏi booking vẫn giữ nguyên số tiền giảm (lượt khuyến mãi đã được trả lại) | Nghiêm trọng — **đã sửa** | API |
| 2 | Nâng cấp gói hội viên làm mất phần thời gian gói cũ đã trả tiền | Nghiêm trọng — **đã sửa** | API |
| 3 | Xác nhận đơn hội viên cũ (gói thấp) ghi đè gói cao đang chạy → khách bị hạ gói | Nghiêm trọng — **đã sửa** | API |
| 4 | Điểm thưởng: không tự cộng khi thanh toán; cộng tay được trên booking đã hủy, cộng trùng, số điểm tùy ý, không gắn chương trình | Trung bình — **sửa một phần** | API + đọc code |
| 5 | Hai đường sửa điểm lệch nhau: sổ giao dịch ≠ số dư, hạng điểm không cập nhật khi cộng qua sổ | Trung bình — **đã sửa** | API |
| 6 | Sửa booking: thêm khuyến mãi / đổi ngày làm mất hoặc tính sai giảm giá hội viên | Trung bình — **đã sửa** | API |
| 7 | Danh sách khuyến mãi công khai, lộ cả mã INACTIVE/nội bộ; không giới hạn lượt dùng mỗi khách | Trung bình — **sửa một phần** | API |
| 8 | Quy tắc giá (cuối tuần/lễ/mùa) và giá cuối tuần/lễ/giờ của bảng giá không bao giờ được áp dụng; bảng giá đã ngưng vẫn tính giá | Trung bình — **đã sửa** | Đọc code + API |
| 9 | Bảng giá nhận `dailyRate` âm → booking có tổng tiền âm; quy tắc giá nhận `percent` 500, danh mục không tồn tại | Trung bình — **đã sửa** | API |
| 10 | Giá hiển thị cho khách khác giá server tính (bỏ qua giá riêng của xe và giảm giá hội viên; cách đọc % khác) | Trung bình — **đã sửa** | Đọc code |
| 11 | Chạy chiến dịch marketing: điều kiện phân khúc dùng thẳng làm `where` Prisma, không chống chạy hai lần đồng thời, `scheduledAt` không có tác dụng | Trung bình — **sửa một phần** | Đọc code |
| 12 | Khuyến mãi: trạng thái nhận chuỗi bất kỳ, nhận cả % lẫn số tiền, không xóa được ngày kết thúc / giới hạn lượt | Nhỏ — **đã sửa** | API |

---

## Chi tiết

### 1. Gỡ khuyến mãi khỏi booking vẫn giữ nguyên số tiền giảm — Nghiêm trọng [Đã xác nhận API]

**Đã sửa (17/12/2026):** khi gỡ hoặc đổi mã, giảm giá tính lại: giảm giá hội viên còn hạn, hoặc mã mới nếu lớn hơn (không cộng dồn, như lúc tạo đơn). Số tiền nhân viên nhập tay gửi kèm vẫn được ưu tiên.

**Vị trí:** `backend/src/modules/booking/booking.service.ts:498-509` (`update`).

**Mô tả:** khi nhân viên gửi `promotionId: ""` (gỡ mã), `promotionChanged = true`, lượt khuyến mãi được trả lại (`releasePromotion`), `promo = null`, nên `discount = dto.discountAmount ?? before.discountAmount` — vẫn là số tiền giảm của mã cũ. Booking không còn `promotionId` nhưng vẫn được giảm, và mã đó lại có thể dùng thêm một lượt. Lặp lại "gắn mã → gỡ mã" trên nhiều booking cho phép một mã giới hạn N lượt giảm cho vô hạn booking. Cũng không áp lại giảm giá hội viên khi gỡ mã.

**Tái hiện:** tạo khuyến mãi 50% (`usageLimit 5`) → admin tạo booking 2 ngày cho khách test với mã: `baseAmount 2.400.000`, `discountAmount 1.200.000`. `PUT /bookings/:id {promotionId: ""}` → 200, `promotionId: null`, **`discountAmount` vẫn 1.200.000, `totalAmount` 1.200.000**; `usedCount` của mã về 0.

**Cách sửa đề xuất:** khi `promotionChanged` và mã mới rỗng, tính lại giảm giá = giảm giá hội viên (hoặc 0) theo `baseAmount`; tổng quát hơn là tách hàm `computeDiscount(base, customer, promo, staffDiscount)` dùng chung cho `create` và `update`.

### 2. Nâng cấp gói hội viên làm mất phần thời gian gói cũ đã trả tiền — Nghiêm trọng [Đã xác nhận API]

**Đã sửa (17/12/2026):** `planAfterPurchase` trong `membership.plans.ts`: khi nâng gói, phần còn lại của gói cũ được quy đổi theo giá thành thời gian cộng thêm cho gói mới. Ví dụ PREMIUM còn 12 tháng + mua VIP 1 tháng → VIP khoảng 7 tháng.

**Vị trí:** `backend/src/modules/membership/membership.service.ts:189-190` (`fulfil`).

**Mô tả:** chỉ khi mua **cùng** gói thì thời gian được nối tiếp. Mua gói khác (PREMIUM → VIP) thì gói mới bắt đầu từ `now` và `membershipExpiresAt` bị ghi đè; phần còn lại của gói cũ (khách đã trả tiền) mất trắng, không quy đổi, không hoàn tiền, không cảnh báo ở checkout.

**Tái hiện:** khách test có PREMIUM 12 tháng (hết hạn 17/12/2027). `POST /membership/checkout {tier: VIP, months: 1, method: CASH}` → nhân viên `POST /membership/orders/:id/confirm` → `startsAt` 17/12/2026, **`expiresAt` 17/01/2027**. Khách mất 11 tháng PREMIUM (≈ 3,3 triệu đồng).

**Cách sửa đề xuất:** khi nâng gói, quy đổi phần còn lại của gói cũ thành tiền (số ngày còn lại × giá ngày gói cũ) và trừ vào giá gói mới, hoặc cộng thời gian quy đổi tương ứng vào gói mới; ít nhất phải báo rõ ở checkout và chặn nếu khách chưa đồng ý.

### 3. Xác nhận đơn hội viên cũ ghi đè gói cao đang chạy → khách bị hạ gói — Nghiêm trọng [Đã xác nhận API]

**Đã sửa (17/12/2026):** xác nhận đơn gói thấp khi gói cao còn hạn không hạ gói nữa: gói cao giữ nguyên, số tháng đã mua được quy đổi theo giá thành thời gian cộng vào cuối gói cao. Thông báo cho khách nói rõ việc quy đổi.

**Vị trí:** `membership.service.ts:81` (kiểm tra "không mua gói thấp hơn" chỉ ở `checkout`), `:176-205` (`fulfil` không kiểm tra lại).

**Mô tả:** quy tắc "không mua gói thấp hơn khi gói cao còn hạn" chỉ kiểm tra lúc tạo đơn. Một đơn PENDING tạo lúc khách còn BASIC (đơn tiền mặt, hoặc thẻ được thanh toán muộn — `fulfil` còn cố ý kích hoạt cả đơn thẻ đã hủy), nếu được xác nhận sau khi khách đã lên VIP (mua đơn khác hoặc nhân viên cấp), sẽ ghi đè thành gói thấp và hạn ngắn.

**Tái hiện:** khách test BASIC → tạo đơn CASH PREMIUM 1 tháng (PENDING) → nhân viên `PATCH /customers/:id/membership {VIP, 12}` → xác nhận đơn PREMIUM → 201; khách thành **PREMIUM, hết hạn 17/01/2027** (VIP 12 tháng mất).

**Cách sửa đề xuất:** trong `fulfil`, nếu khách đang có gói cao hơn còn hạn thì nối gói mua thêm vào sau gói hiện tại (hoặc chuyển đơn sang trạng thái cần xử lý/hoàn tiền) thay vì ghi đè; `confirmCash` nên từ chối khi đơn không còn hợp lệ.

### 4. Điểm thưởng: không tự cộng, cộng tay không kiểm soát — Trung bình [Đã xác nhận API + Đọc code]

**Vị trí:** `backend/src/modules/loyalty-transaction/loyalty-transaction.service.ts:75-98`; `loyalty-transaction.controller.ts:27-31` (`@Roles('ADMIN','EMPLOYEE')`); không có chỗ nào trong booking/billing/payment cộng điểm (`grep loyaltyPoints` chỉ thấy `customer.service.ts:176` và module này). `LoyaltyProgram.pointsPer100k`, `minAmount` không được dùng ở đâu; `Customer.totalSpent` không bao giờ được cập nhật.

**Mô tả:**
- Khách thanh toán xong không được cộng điểm tự động; chương trình điểm chỉ là dữ liệu trang trí.
- Nhân viên cộng tay: không kiểm tra booking thuộc khách, booking đã thanh toán hay đã hủy, không chặn cộng hai lần cho cùng booking, số điểm tùy ý (không tính từ `pointsPer100k`), `programId` không bắt buộc.
- `type` nhận chuỗi bất kỳ; mọi giá trị khác `redeem` đều thành cộng điểm.
- Điểm "đổi" (redeem) chỉ bị trừ, không tạo khoản giảm giá nào trên booking/hóa đơn.

**Tái hiện:** hủy booking test → `employee1` `POST /loyalty-transactions {bookingId: <booking đã hủy>, type: earn, points: 6.000.000}` hai lần → cả hai 201. `type: "bonus", points: 5` → 201, lưu `type: "bonus"`, +5 điểm.

**Cách sửa đề xuất:** cộng điểm tự động khi hóa đơn PAID (điểm = `floor(totalAmount / 100.000) × pointsPer100k` của chương trình đang áp dụng, nếu ≥ `minAmount`), duy nhất mỗi booking (unique `bookingId + type=earn`), thu hồi khi hoàn tiền; giao dịch tay chỉ admin, `type` dùng `@IsIn(['earn','redeem','adjust'])`, bắt buộc lý do; redeem phải gắn với booking/hóa đơn và tạo khoản giảm tương ứng.

### 5. Hai đường sửa điểm lệch nhau — Trung bình [Đã xác nhận API]

**Vị trí:** `customer.controller.ts:55-59` + `customer.service.ts:176-191` (`PATCH /customers/:id/loyalty/:points`); `loyalty-transaction.service.ts:75-98`.

**Mô tả:** `PATCH .../loyalty/:points` (cả nhân viên) cộng/trừ số dư trực tiếp, **không ghi sổ `LoyaltyTransaction`**, và kẹp số dư âm về 0 (nuốt mất phần trừ dư). Ngược lại `POST /loyalty-transactions` ghi sổ nhưng **không tính lại `loyaltyTier`**. Kết quả: số dư ≠ tổng sổ, hạng điểm sai.

**Tái hiện:** khách test được cộng 12.000.005 điểm qua `/loyalty-transactions` → `loyaltyPoints 12.000.005` nhưng **`loyaltyTier` vẫn BASIC** (ngưỡng SILVER > 5.000.000). Sau đó `employee1` `PATCH /customers/:id/loyalty/-3000000` → 200, `loyaltyPoints 9.000.005`, tier SILVER; sổ giao dịch vẫn 3 dòng, **tổng 12.000.005**.

**Cách sửa đề xuất:** bỏ `PATCH /customers/:id/loyalty/:points` hoặc cho nó đi qua `LoyaltyTransactionService` (type `adjust`); tính lại `loyaltyTier` trong cùng transaction ở mọi đường thay đổi điểm.

### 6. Sửa booking làm mất hoặc tính sai giảm giá hội viên — Trung bình [Đã xác nhận API]

**Vị trí:** `booking.service.ts:498-509` (`update`); so với `:357-369` (`create` chọn mức có lợi hơn giữa hội viên và khuyến mãi).

**Mô tả:** `update` không biết đến giảm giá hội viên: gắn mã khuyến mãi thì dùng giảm của mã kể cả khi kém hơn mức hội viên; đổi ngày khi không có mã thì giữ nguyên **số tiền** giảm cũ (`before.discountAmount`) thay vì tính lại % trên giá mới.

**Tái hiện:** khách test VIP (20%) đặt 2 ngày: giảm 480.000/2.400.000. `PUT {promotionId: <mã 5%>}` → giảm **120.000** (khách mất 360.000). Kéo dài lên 7 ngày → base 8.400.000, giảm 420.000 (5%) thay vì 1.680.000 (20%). Theo code, booking VIP không mã mà kéo dài ngày vẫn chỉ được giảm 480.000 cũ.

**Cách sửa đề xuất:** dùng chung hàm tính giảm giá với `create` (lấy max(hội viên, khuyến mãi) theo `baseAmount` mới, chỉ giữ số tiền cố định khi nhân viên nhập tay `discountAmount`).

### 7. Danh sách khuyến mãi công khai, lộ mã INACTIVE; không giới hạn lượt mỗi khách — Trung bình [Đã xác nhận API]

**Vị trí:** `backend/src/modules/promotion/promotion.controller.ts:12-20` (`GET /promotions`, `GET /promotions/:id` không có guard); `booking.service.ts:176-199` (`validatePromotion`); model `Promotion` không có giới hạn theo khách.

**Mô tả:** ai không đăng nhập cũng liệt kê được toàn bộ khuyến mãi (mọi trạng thái, `usageLimit`, `usedCount`), nên mã nội bộ/chưa phát hành bị lộ — trang khách chỉ cần `active=true`. Ngoài ra không có giới hạn "mỗi khách một lần": một khách dùng được một mã cho đến hết `usageLimit` (hoặc vô hạn nếu không đặt), và đặt–hủy liên tục vẫn được trả lượt.

**Tái hiện:** tạo khuyến mãi `status: INACTIVE` → `GET /promotions?search=AUDITP` **không token** → 200, trả về `AUDITPINACT:INACTIVE`.

**Cách sửa đề xuất:** endpoint công khai chỉ trả khuyến mãi đang hiệu lực (và chỉ trường cần hiển thị); danh sách đầy đủ cho `@Staff()`; thêm `perCustomerLimit` và đếm booking không hủy của khách với mã đó trong `validatePromotion`.

### 8. Quy tắc giá và giá cuối tuần/lễ không bao giờ được áp dụng; bảng giá đã ngưng vẫn tính — Trung bình [Đọc code + API]

**Vị trí:** `booking.service.ts:130-141` (`calcPrice`); `backend/src/modules/pricing-rule/*`; `price-list.service.ts:96-104` (`deactivate`).

**Mô tả:** `calcPrice` = số ngày × `dailyRate` (hoặc giá riêng của xe). Không đọc `PricingRule` (module chỉ có CRUD, không module nào khác dùng), không dùng `weekendRate`, `holidayRate`, `hourlyRate`, cũng không kiểm tra `priceList.isActive`. Admin cấu hình phụ thu cuối tuần/lễ trên màn hình nhưng không có tác dụng; ngưng bảng giá không ngăn tính giá theo nó. Đổi giá bảng giá chỉ ảnh hưởng booking cũ khi nhân viên sửa ngày/xe (lúc đó giá cũ bị tính lại theo giá mới mà không báo).

**Tái hiện:** tạo quy tắc giá `type: weekend, percent: 500` → 201; mọi booking vẫn tính đúng số ngày × giá ngày. `grep -rn pricingRule backend/src` ngoài module chỉ thấy `app.module.ts`.

**Cách sửa đề xuất:** trong `calcPrice`, tính theo từng ngày: ngày lễ → `holidayRate`, cuối tuần → `weekendRate`, sau đó áp các `PricingRule` hiệu lực theo danh mục/xe (một quy tắc mỗi ngày, có thứ tự ưu tiên để không áp hai lần); từ chối khi bảng giá `isActive = false`. Nếu không định làm, ẩn các màn hình/trường này để admin không tưởng là có hiệu lực.

### 9. Bảng giá nhận giá âm; quy tắc giá không kiểm tra miền giá trị — Trung bình [Đã xác nhận API]

**Vị trí:** `price-list/dto/create-pricelist.dto.ts:22-36` (`dailyRate`, `hourlyRate`, `weekendRate`, `holidayRate` chỉ `@IsNumber()`, không `@Min`); `update-pricelist.dto.ts` tương tự; `pricing-rule/dto/create-pricing-rule.dto.ts:16-24` (`percent` không `@Max`), `pricing-rule.service.ts:113-128` (không kiểm tra `categoryId` tồn tại, `type` tự do); `booking.service.ts:137` (`!dailyRate` chỉ chặn 0/null).

**Mô tả:** `dailyRate` âm được lưu; xe dùng bảng giá đó sẽ có `baseAmount` âm, `discount = min(discount, base)` âm, `totalAmount` âm → hóa đơn âm. Quy tắc giá nhận `percent: 500` và `categoryId` không tồn tại.

**Tái hiện:** `POST /price-lists {dailyRate: -500000}` → 201, `dailyRate: -500000`. `POST /pricing-rules {categoryId: "000000000000000000000000", type: "weekend", percent: 500}` → 201.

**Cách sửa đề xuất:** `@IsPositive()` cho `dailyRate`, `@Min(0)` cho các giá khác; `calcPrice` từ chối `dailyRate <= 0`; quy tắc giá `@Max(100)` (hoặc giới hạn hợp lý nếu là phụ thu), `type` `@IsIn`, kiểm tra danh mục tồn tại.

### 10. Giá hiển thị cho khách khác giá server tính — Trung bình [Đọc code]

**Vị trí:** `frontends/app/(user-group)/user/bookings/[slug]/page.tsx:247-258` (`calculateAmount`, `calculateDiscount`), `:423`; so với `booking.service.ts:130-147, 357-369`.

**Mô tả:**
- Màn hình lấy `vehicle.priceList.dailyRate`, bỏ qua `overrideDailyRate` khi `overridePriceEnabled` → xe có giá riêng hiển thị một giá, server thu giá khác.
- Không hiển thị giảm giá hội viên; khách VIP chọn mã 10% thấy giảm 10%, server lại áp 20% hội viên và **không dùng mã**, nên số tiền khác dự kiến.
- Khuyến mãi có `discountPercent: 0` và `discountAmount > 0` (DTO cho phép cả hai): frontend tính 0đ (`percent != null`), server giảm `discountAmount` (`discountPercent ? ... : amount`).

**Cách sửa đề xuất:** thêm endpoint báo giá `POST /bookings/quote` dùng đúng `calcPrice` + logic giảm giá của server, frontend chỉ hiển thị kết quả; và chỉ cho khuyến mãi có đúng một trong hai kiểu giảm.

### 11. Chạy chiến dịch marketing không an toàn — Trung bình [Đọc code]

**Vị trí:** `backend/src/modules/marketing-campaign/marketing-campaign.service.ts:137-190` (`execute`); `customer-segment/dto/create-customer-segment.dto.ts` (`conditions` là object tự do).

**Mô tả:**
- `segment.conditions` (JSON admin gõ tay ở màn hình phân khúc) được dùng thẳng làm `where` của `prisma.customer.findMany`. Sai tên trường → lỗi 500; `{}` (giá trị mặc định của form) → gửi email cho **toàn bộ khách**. Không có khái niệm đồng ý nhận tin.
- Kiểm tra `status === 'COMPLETED'` rồi mới cập nhật, không có điều kiện → bấm "chạy" hai lần (hoặc hai admin) sẽ xếp hàng gửi email hai lần cho mọi khách.
- `scheduledAt` được lưu nhưng không có job nào chạy chiến dịch theo lịch.
- `totalQueued` đếm cả khách không có email.

**Cách sửa đề xuất:** định nghĩa schema điều kiện phân khúc (ví dụ `loyaltyTier`, `membershipTier`, khoảng chi tiêu…) và tự dựng `where` từ đó; đổi trạng thái bằng `updateMany({where: {id, status: {in: ['DRAFT','SCHEDULED']}}, data: {status: 'RUNNING'}})` trước khi xếp hàng và bỏ qua nếu `count = 0`; thêm job chạy theo `scheduledAt`; lọc khách đã đồng ý nhận tin.

### 12. Khuyến mãi: kiểm tra dữ liệu lỏng — Nhỏ [Đã xác nhận API]

**Vị trí:** `promotion/dto/create-promotion.dto.ts:16-43`, `update-promotion.dto.ts`; `promotion.service.ts:131-160`.

**Mô tả:**
- `status` nhận chuỗi bất kỳ (`"whatever"` → 201); mã có trạng thái lạ không dùng được và cũng không hiện trong bộ lọc.
- Nhận cùng lúc `discountPercent` và `discountAmount` (10% và 9.999.999) — server chỉ dùng % nên số tiền bị bỏ qua mà không báo (và lệch với frontend, xem #10).
- `update` không xóa được `endDate`/`startDate`/`usageLimit` (gửi `""` → 400, `null` bị bỏ qua), nên không gia hạn vô thời hạn được; `usageLimit` có thể hạ xuống dưới `usedCount` mà không cảnh báo.

**Tái hiện:** `POST /promotions {status: "whatever", discountPercent: 10, discountAmount: 9999999}` → 201. `PUT /promotions/:id {endDate: ""}` → 400 "endDate must be a valid ISO 8601 date string".

**Cách sửa đề xuất:** `@IsIn(['ACTIVE','INACTIVE'])`; bắt buộc đúng một kiểu giảm; cho `null` để xóa ngày/giới hạn; từ chối `usageLimit < usedCount`.
