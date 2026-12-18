# Rà soát lỗi nghiệp vụ: đặt xe, giá, cọc, bàn giao, hợp đồng, thanh toán

Ngày rà soát: 16/12/2026. Phạm vi: `backend/src/modules` (booking, contact/contract, deposit, handover, return-report, billing, payment-gateway, customer, phân quyền `common/access`).

**Cách kiểm tra**
- Đọc code toàn bộ luồng: đặt xe → hợp đồng → cọc → bàn giao → trả xe → hóa đơn → thanh toán.
- Các lỗi đánh dấu **[Đã xác nhận API]** được tái hiện bằng cách gọi API thật trên backend local (database Atlas `rental`) với tài khoản test `admin@rental.com`, `employee1@rental.com` (chi nhánh Quận 1), `customer1@rental.com`. Toàn bộ 10 booking test (ghi chú `[AUDIT-TEST]`) cùng hợp đồng, cọc, bàn giao, thông báo đi kèm đã được xóa sau khi test; chỉ còn lại các dòng nhật ký audit.
- Các lỗi đánh dấu **[Đọc code]** chưa tái hiện bằng API (cần Stripe, cần chờ hàng đợi 30 phút, hoặc chỉ là thiếu nghiệp vụ).

**Phần đã làm tốt** (không phải lỗi): chống đặt trùng xe (khóa Redis + ghi đè vehicle trong transaction + kiểm tra khoảng thời gian half-open), máy trạng thái booking, chống dùng khuyến mãi vượt giới hạn, hoàn cọc / trừ cọc vào hóa đơn có kiểm tra đồng thời, webhook Stripe idempotent, khách chỉ xem/sửa được booking, hóa đơn, hồ sơ của mình, khách không tự đặt giảm giá hay đổi `userId`.

---

## Tóm tắt

| # | Lỗi | Mức độ | Xác nhận |
|---|-----|--------|----------|
| 1 | Đổi trạng thái booking thủ công bỏ qua quy trình → booking kẹt vĩnh viễn | Nghiêm trọng | API — **đã sửa** |
| 2 | Xóa hợp đồng của booking đã ký → booking kẹt, không tạo lại được hợp đồng | Nghiêm trọng | API — **đã sửa** |
| 3 | Hủy booking đã nhận cọc → cọc vẫn "đang giữ", không có gì nhắc hoàn tiền | Nghiêm trọng | API + đọc code — **đã sửa** |
| 4 | Stripe: một hóa đơn có thể bị thu tiền hai lần | Nghiêm trọng | Đọc code — **đã sửa** (chưa test với Stripe) |
| 5 | Xe trạng thái `UNAVAILABLE` ("Hết xe") vẫn đặt được | Trung bình | API — **đã sửa** |
| 6 | Đặt xe với ngày nhận trong quá khứ | Trung bình | API — **đã sửa** |
| 7 | Chi nhánh nhận xe không cần khớp chi nhánh của xe | Trung bình | API — **đã sửa** |
| 8 | Sửa booking sau khi ký hợp đồng → hợp đồng và PDF giữ số tiền, ngày cũ | Trung bình | API — **đã sửa** |
| 9 | Hoàn toàn bộ cọc khi xe vẫn đang cho thuê | Trung bình | API — **đã sửa** |
| 10 | Nhân viên không bị giới hạn theo chi nhánh | Trung bình (cần xác nhận thiết kế) | API — **đã sửa** |
| 11 | Không có phí trả trễ; trả xe ở chi nhánh khác không cập nhật chi nhánh của xe | Nhỏ / thiếu nghiệp vụ | Đọc code — **đã sửa** |
| 12 | Lịch ngày bận của xe lệch múi giờ và chặn cả ngày trả xe | Nhỏ | Đọc code — **đã sửa** |
| 13 | Hợp đồng: đổi trạng thái nhận chuỗi bất kỳ, ký được hợp đồng của booking đã hủy | Nhỏ | Đọc code — **đã sửa** |
| 14 | Tiền tệ Stripe lấy từ phía client | Nhỏ | Đọc code — **đã sửa** |
| 15 | Redis tắt → không có job tự hủy, booking chờ giữ xe mãi | Nhỏ | Đọc code — **đã sửa** |
| 16 | Nhật ký audit của cọc, bàn giao, trả xe không ghi người thao tác | Nhỏ | Đọc code — **đã sửa** |

---

## Chi tiết

### 1. Đổi trạng thái booking thủ công bỏ qua quy trình → booking kẹt vĩnh viễn — Nghiêm trọng [Đã xác nhận API]

**Vị trí:** `backend/src/modules/booking/booking.service.ts:42-49` (bảng `TRANSITIONS`), `:455-470` (`changeStatus`); endpoint `PATCH /bookings/:id/status` (nhân viên và admin).

**Mô tả:** `changeStatus` chỉ kiểm tra bảng chuyển trạng thái, không kiểm tra giấy tờ đi kèm. Cho phép `PENDING → CONTRACTED` khi chưa có hợp đồng, và `CONTRACTED → ONGOING` khi chưa có cọc và chưa bàn giao. Các bước sau lại đòi đúng trạng thái trước, nên booking không đi tiếp được và cũng không hủy được.

**Tái hiện:**
- Kịch bản A: tạo booking → `PATCH status CONTRACTED` → 200. `POST /contracts {bookingId}` → **400** "Cannot create a contract for a booking that is CONTRACTED". Booking ở CONTRACTED mãi mà không có hợp đồng; bàn giao đòi có cọc, trả xe đòi có hợp đồng.
- Kịch bản B: tạo booking + hợp đồng → `PATCH status ONGOING` → 200. `POST /return-report` → **400** "Deposit must be created before return report". `POST /handover` → **400** "Booking must be CONTRACTED before handover". `PATCH /cancel` (admin) → **400** "Cannot cancel a booking that is ONGOING". Booking kẹt ở ONGOING, **xe bị giữ vĩnh viễn** (ONGOING nằm trong `ACTIVE_STATUSES`).

**Cách sửa đề xuất:** bỏ `CONTRACTED` và `ONGOING` khỏi đích của `changeStatus` (chỉ cho `CONFIRMED`); CONTRACTED chỉ do tạo hợp đồng, ONGOING chỉ do bàn giao, COMPLETED chỉ do hóa đơn đã thanh toán + có biên bản trả xe. Hoặc giữ nhưng kiểm tra điều kiện tương ứng (có contract / có deposit + handover) trước khi đổi.

### 2. Xóa hợp đồng của booking đã ký → booking kẹt — Nghiêm trọng [Đã xác nhận API]

**Vị trí:** `backend/src/modules/contact/contract.service.ts:223-226` (`delete`), `contract.controller.ts:65` (cả lớp là `@Staff()`, nên nhân viên xóa được).

**Mô tả:** xóa hợp đồng không kiểm tra trạng thái booking và không đưa booking về trạng thái trước. Booking vẫn CONTRACTED (hoặc ONGOING), không còn hợp đồng, và không tạo lại được hợp đồng.

**Tái hiện:** tạo booking + hợp đồng → nhân viên `DELETE /contracts/:id` → **200**. `POST /contracts {bookingId}` → **400** "...booking that is CONTRACTED". `GET /bookings/:id` → `status: CONTRACTED`, `contract: null`.

**Cách sửa đề xuất:** chỉ cho xóa hợp đồng khi booking chưa ONGOING và chưa có cọc/bàn giao; trong cùng transaction đưa booking về `CONFIRMED`. Nên giới hạn xóa hợp đồng cho admin (`@AdminOnly`). Với hợp đồng đã ký, nên hủy (status CANCELLED) thay vì xóa.

### 3. Hủy booking đã nhận cọc → cọc vẫn "đang giữ" — Nghiêm trọng [Đã xác nhận API + đọc code]

**Vị trí:** `booking.service.ts:474-493` (`cancel`), `booking.processor.ts:35` (tự hủy sau 30 phút), `deposit/deposit.service.ts:41` (`create` cho phép tạo cọc khi booking còn PENDING).

**Mô tả:**
- Hủy booking (khách tự hủy khi PENDING/CONFIRMED, nhân viên hủy tới CONTRACTED) không đụng gì tới cọc: cọc vẫn `HELD`, không có bút toán hoàn, không thông báo nhân viên. Hóa đơn (nếu đã tạo) cũng không bị hủy.
- Hàng đợi tự hủy sau 30 phút chỉ kiểm tra `status: 'PENDING'`, không kiểm tra đã có cọc. Mà cọc lại tạo được khi booking còn PENDING. Khách đặt cọc xong mà nhân viên chưa xác nhận trong 30 phút thì booking bị hủy, tiền cọc treo.

**Tái hiện (API):** tạo booking → `POST /deposit {totalAmount: 500000}` → khách `PATCH /bookings/:id/cancel` → **200**, booking `CANCELLED`; `GET /deposit/:bookingId` → `status: HELD`, `refundedAmount: 0`.

**Cách sửa đề xuất:** khi hủy booking có cọc, hoặc tự đánh dấu cọc cần hoàn (`PENDING_REFUND`) và báo nhân viên, hoặc chặn hủy cho tới khi xử lý cọc. Job tự hủy bỏ qua booking đã có cọc (hoặc tạo cọc thì tự chuyển booking sang CONFIRMED). Hủy hóa đơn chưa thanh toán khi hủy booking.

### 4. Stripe: một hóa đơn có thể bị thu tiền hai lần — Nghiêm trọng [Đọc code]

**Vị trí:** `payment-gateway/payment-gateway.service.ts:74-110` (`createPaymentIntent`), `:143-168` (`handlePaymentSuccess`).

**Mô tả:** số còn nợ chỉ tính payment `SUCCESS`, bỏ qua các payment `PENDING` (intent đã tạo nhưng chưa trả). Khách mở trang thanh toán hai lần (hai tab, hoặc bấm lại sau khi lỗi mạng) sẽ có hai intent, mỗi cái bằng toàn bộ số nợ. Trả cả hai thì webhook chuyển cả hai sang SUCCESS mà không kiểm tra hóa đơn đã PAID; khách bị thu gấp đôi, hệ thống ghi nhận thừa tiền mà không có quy trình hoàn.

**Kịch bản:** hóa đơn còn nợ 2.000.000 → gọi `POST /payment-gateway/stripe/create-intent` hai lần → hai intent 2.000.000 → thanh toán cả hai → tổng đã thu 4.000.000.

**Cách sửa đề xuất:** trước khi tạo intent mới, hủy (`cancelIntent`) các intent PENDING cũ của hóa đơn, hoặc trả lại intent PENDING đang có thay vì tạo mới. Trong webhook, nếu hóa đơn đã đủ tiền thì tự tạo refund cho phần thừa hoặc đánh dấu để hoàn.

### 5. Xe "UNAVAILABLE" vẫn đặt được — Trung bình [Đã xác nhận API]

**Vị trí:** `booking.service.ts:19` (`UNRENTABLE_VEHICLE_STATUSES = ['MAINTENANCE','INACTIVE','RETIRED','SOLD']`).

**Mô tả:** giao diện hiển thị `UNAVAILABLE` là "Không khả dụng" / "Hết xe" (`frontends/app/(user-group)/user/cars/page.tsx:298`), nhưng backend không chặn trạng thái này.

**Tái hiện:** khách `POST /bookings` cho xe VinFast VF8 Plus (status `UNAVAILABLE`) → **201**, booking được tạo.

**Cách sửa đề xuất:** thêm `UNAVAILABLE` vào danh sách không cho thuê (hoặc đổi sang danh sách trắng: chỉ `AVAILABLE`).

### 6. Đặt xe với ngày nhận trong quá khứ — Trung bình [Đã xác nhận API]

**Vị trí:** `booking.service.ts:263-266` (`create`) và `:407-409` (`update`): chỉ kiểm tra `pickup < return`.

**Tái hiện:** khách đặt xe nhận ngày 01/12/2026, trả 03/12/2026 (hôm nay là 16/12/2026) → **201**, tổng 2.400.000. Booking quá khứ này còn chiếm lịch xe trong khoảng đó và tính tiền như bình thường.

**Cách sửa đề xuất:** với khách, bắt buộc `pickupDate >= now` (cho trừ hao vài phút); nhân viên có thể cho phép ngày quá khứ khi nhập bù nhưng nên giới hạn.

### 7. Chi nhánh nhận xe không cần khớp chi nhánh của xe — Trung bình [Đã xác nhận API]

**Vị trí:** `booking.service.ts:257-330` (`create` lưu `dto.branchId` mà không so với `vehicle.branchId`; `returnBranchId` cũng không kiểm tra tồn tại).

**Tái hiện:** khách đặt VinFast Lux A2.0 (thuộc chi nhánh Quận 1, TP.HCM) với `branchId` = chi nhánh Cầu Giấy, Hà Nội → **201**. Booking hiện ở danh sách chi nhánh Hà Nội; nhân viên Hà Nội phải giao một xe đang nằm ở TP.HCM. Thông báo đơn mới cũng gửi sai chi nhánh.

**Cách sửa đề xuất:** lấy `branchId` từ xe (bỏ khỏi DTO cho khách), hoặc từ chối khi khác. Kiểm tra `returnBranchId` tồn tại.

### 8. Sửa booking sau khi ký hợp đồng → hợp đồng giữ số tiền, ngày cũ — Trung bình [Đã xác nhận API]

**Vị trí:** `booking.service.ts:400-452` (`update` cho sửa khi `CONTRACTED`), `contract.service.ts` lưu `totalAmount`, `startDate`, `endDate` một lần khi tạo.

**Tái hiện:** booking Mercedes C300 10/05→12/05/2027 + hợp đồng → `PUT /bookings/:id {returnDate: 15/05}` → **200**. Booking `totalAmount: 11.000.000`, hợp đồng vẫn `totalAmount: 4.400.000`, `endDate: 12/05`. File PDF hợp đồng cũng in số cũ; mức cọc gợi ý 30% ở màn hình nhân viên lấy theo hợp đồng.

**Cách sửa đề xuất:** khi booking đã CONTRACTED, hoặc chặn sửa ngày/xe/giá (phải hủy hợp đồng trước), hoặc cập nhật hợp đồng trong cùng transaction và tạo lại PDF. Tương tự nếu đã có hóa đơn (subtotal của hóa đơn cũng là bản chụp).

### 9. Hoàn toàn bộ cọc khi xe vẫn đang cho thuê — Trung bình [Đã xác nhận API]

**Vị trí:** `deposit/deposit.service.ts:100-130` (`refund`).

**Mô tả:** hoàn cọc không kiểm tra trạng thái booking. Nhân viên có thể hoàn hết cọc khi xe còn ở chỗ khách; lúc trả xe không còn gì để trừ phụ phí hư hỏng, xăng, quá km.

**Tái hiện:** booking ONGOING (đã hợp đồng, cọc 500.000, bàn giao) → nhân viên `POST /deposit/:id/refund {amount: 500000}` → **201**, cọc `REFUNDED`.

**Cách sửa đề xuất:** chỉ cho hoàn khi booking `COMPLETED`/`CANCELLED` (hoặc sau khi đã có biên bản trả xe); hoàn khi ONGOING thì bắt buộc quyền admin và ghi lý do.

### 10. Nhân viên không bị giới hạn theo chi nhánh — Trung bình, cần xác nhận thiết kế [Đã xác nhận API]

**Vị trí:** mọi endpoint `@Staff()` (`common/access/decorators.ts`): booking, hợp đồng, cọc, bàn giao, trả xe, hóa đơn theo chi nhánh nhận `branchId` từ URL mà không so với chi nhánh của nhân viên.

**Tái hiện:** `employee1` (chi nhánh Quận 1) gọi `GET /bookings/branch/<Cầu Giấy>` → **200**, xem được booking và thông tin khách của Hà Nội; `PATCH /bookings/<booking Hà Nội>/status {CONFIRMED}` → **200**.

**Cách sửa đề xuất:** nếu nhân viên chỉ được làm việc ở chi nhánh mình (bảng Employee có `branchId`), thêm kiểm tra trong `AccessService` (ví dụ `assertStaffBranch(user, branchId)`) cho các endpoint theo chi nhánh và theo booking. Nếu thiết kế là nhân viên làm được mọi chi nhánh thì bỏ qua mục này.

### 11. Không có phí trả trễ; trả xe ở chi nhánh khác không cập nhật xe — Nhỏ / thiếu nghiệp vụ [Đọc code]

**Vị trí:** `return-report/return-report.service.ts:59-84` (chỉ tính phụ phí xăng, quá km, hư hỏng, khác); không có chỗ nào cập nhật `vehicle.branchId` (chỉ maintenance, review, đếm lượt xem ghi vào vehicle).

**Mô tả:** khách trả trễ so với `returnDate` không bị tính thêm ngày nào. Xe trả ở `returnBranchId` khác vẫn ghi là thuộc chi nhánh cũ, nên danh sách xe, tìm xe trống và thông báo đều sai chi nhánh. Số odo khi trả cũng không cập nhật vào xe.

**Cách sửa đề xuất:** khi tạo biên bản trả xe, tính phụ phí trễ = số ngày (làm tròn lên) × giá ngày nếu thời điểm trả > `returnDate`; cập nhật `vehicle.branchId = returnBranchId` và số km của xe.

### 12. Lịch ngày bận của xe lệch múi giờ và chặn cả ngày trả xe — Nhỏ [Đọc code]

**Vị trí:** `booking.service.ts:513-579` (`getDateAvailable`).

**Mô tả:** ngày được tính bằng `toISOString().split('T')[0]` (giờ UTC). Booking nhận xe trước 7:00 sáng giờ Việt Nam bị hiển thị bận từ hôm trước. Vòng lặp `cursor <= range.end` đánh dấu luôn ngày trả xe là bận, trong khi kiểm tra trùng lịch ở backend là half-open (trả 10:00 thì 10:00 hôm đó đặt được). Trên lịch khách không chọn được ngày đó dù backend cho phép.

**Cách sửa đề xuất:** tính ngày theo múi giờ `Asia/Ho_Chi_Minh`; trả về khoảng có giờ cụ thể (hoặc không đánh dấu ngày trả nếu giờ trả trước giờ nhận chuẩn).

### 13. Hợp đồng: đổi trạng thái tùy ý, ký được hợp đồng của booking đã hủy — Nhỏ [Đọc code]

**Vị trí:** `contract.service.ts:194-203` (`changeStatus` ghi thẳng `status` nhận từ body, không kiểm tra giá trị hay chuyển trạng thái), `:205-221` (`sign` không kiểm tra trạng thái hợp đồng/booking).

**Cách sửa đề xuất:** dùng enum và bảng chuyển trạng thái như booking; chặn ký khi booking `CANCELLED` hoặc hợp đồng đã `CANCELLED`. Hủy booking thì hủy luôn hợp đồng.

### 14. Tiền tệ Stripe lấy từ phía client — Nhỏ [Đọc code]

**Vị trí:** `payment-gateway/payment-gateway.controller.ts:22-26`.

**Mô tả:** số tiền hóa đơn là VND nhưng `currency` lấy từ body. Gửi `currency: 'usd'` thì intent bị tạo với 2.000.000 USD; webhook ghi lại số tiền theo đơn vị đó như thể là VND. Không khai thác được để trả ít hơn (VND gần như là đồng tiền nhỏ nhất Stripe hỗ trợ), nhưng có thể làm sai số liệu.

**Cách sửa đề xuất:** cố định `vnd` ở server, bỏ `currency` khỏi body.

### 15. Redis tắt → không có job tự hủy — Nhỏ [Đọc code]

**Vị trí:** `booking.service.ts:335-341` (lỗi `bookingQueue.add` chỉ ghi log), `shared/redis/redis.service.ts:46-49` (khóa trả token giả khi Redis tắt).

**Mô tả:** khi Redis không chạy, đặt xe vẫn thành công (khóa giả; chống trùng vẫn nhờ transaction MongoDB) nhưng job tự hủy sau 30 phút không được tạo. Booking PENDING không ai xử lý sẽ giữ xe mãi.

**Cách sửa đề xuất:** thêm cron dọn định kỳ: hủy booking PENDING quá 30 phút không có cọc (không phụ thuộc Bull).

### 16. Nhật ký audit không ghi người thao tác — Nhỏ [Đọc code]

**Vị trí:** `deposit/deposit.controller.ts:30-31` và các route khác của cùng controller, `handover/handover.controller.ts:22-23`, `return-report/return-report.controller.ts:17-18`: gọi service mà không truyền `user.id`, nên `actorId` trong audit là `null`.

**Mô tả:** không truy được ai đã tạo cọc, hoàn cọc, bàn giao, lập biên bản trả xe — những thao tác liên quan tiền.

**Cách sửa đề xuất:** thêm `@CurrentUser() user` và truyền `user.id` như `BookingController`.

---

## Đã sửa (16/12/2026)

| Mục | Thay đổi | Kiểm lại bằng API |
|-----|----------|-------------------|
| 1 | `booking.service.ts`: `PATCH /bookings/:id/status` chỉ còn cho PENDING → CONFIRMED. CONTRACTED do tạo hợp đồng, ONGOING do bàn giao, COMPLETED do hóa đơn đã trả, CANCELLED do `/cancel`. Nhân viên hủy được booking ONGOING chưa bàn giao (dữ liệu kẹt cũ). | → CONTRACTED/ONGOING/COMPLETED: 400; → CONFIRMED: 200 |
| 2 | `contract.service.ts` `delete`: chỉ admin (`@AdminOnly`); từ chối khi đã bàn giao; booking CONTRACTED quay về CONFIRMED trong cùng transaction. | nhân viên xóa: 403; admin xóa: 200, booking về CONFIRMED, tạo lại hợp đồng: 201; xóa sau bàn giao: 400 |
| 3 | `booking.service.ts` `cancel` → `settleCancelledBookingMoney`: hóa đơn chưa có thanh toán nào bị hủy và trả phần cọc đã trừ về cọc; cọc còn tiền chuyển `PENDING_REFUND` (nhãn "Chờ hoàn cọc" ở màn hình nhân viên). `booking.processor.ts`: job 30 phút không tự hủy booking đã có cọc. | hủy booking có cọc 500.000 + hóa đơn trừ cọc 200.000: cọc `PENDING_REFUND`, `usedAmount` 0, hóa đơn `CANCELLED` |
| 4 | `payment-gateway.service.ts`: trước khi tạo intent mới, hủy các intent PENDING chưa trả (nếu có intent đang xử lý/đã trả thì báo lỗi); webhook tự hoàn phần thu vượt số phải trả. | Chưa kiểm được: cần thanh toán thật qua Stripe test |
| 14 | Tiền tệ cố định `vnd` ở server, bỏ `currency` khỏi body. | — |

| 8, 13 | Làm lại tính năng hợp đồng (xem mục dưới). | Có, bằng API và trình duyệt |

| 5, 6, 7, 12, 15 | Đặt xe (xem "Đợt sửa thứ hai"). | Có, bằng API |
| 9, 11 | Cọc và trả xe. | Có, bằng API |
| 10, 16 | Phân quyền theo chi nhánh, nhật ký ghi người thao tác. | Có, bằng API |

Tất cả 16 mục đã sửa.

### Đợt sửa thứ hai

- **5**: xe `UNAVAILABLE` không đặt được nữa. Xe `RENTED` vẫn đặt được cho những ngày trống, vì lịch bận tính theo đơn đặt xe.
- **6**: ngày nhận xe không được ở quá khứ (cho trừ hao 15 phút). Khi sửa đơn, chỉ kiểm tra nếu ngày nhận thay đổi.
- **7**: chi nhánh nhận xe lấy theo xe; gửi chi nhánh khác thì báo lỗi. Chi nhánh trả xe phải tồn tại. Đổi xe sang chi nhánh khác thì đơn đi theo xe.
- **9**: chỉ hoàn cọc khi đơn đã hoàn tất, đã hủy hoặc đã có biên bản trả xe.
- **10**: nhân viên chỉ xem và thao tác được đơn, hợp đồng, cọc, bàn giao, trả xe, hóa đơn, bảo dưỡng của chi nhánh mình (đơn nhận hoặc trả ở chi nhánh đó). Admin không bị giới hạn. Nhân viên chưa được gán chi nhánh bị từ chối.
- **11**: trả trễ quá 1 giờ (đổi được bằng cấu hình `lateReturnGraceHours`) thì tính phụ phí `LATE_RETURN` = số ngày trễ (làm tròn lên) × giá ngày, cộng vào hóa đơn. Xe chuyển sang chi nhánh trả xe, số km cập nhật theo biên bản.
- **12**: lịch ngày bận tính theo giờ Việt Nam; ngày trả xe không bị chặn. Trang đặt xe của khách cũng gửi đúng ngày đã chọn (trước đây lệch một ngày do UTC) và kiểm tra trùng lịch theo giờ.
- **15**: ngoài job Bull, có thêm vòng quét mỗi 5 phút hủy đơn chờ quá 30 phút chưa đặt cọc. Job Bull và vòng quét dùng chung một hàm hủy (trả lại khuyến mãi, xử lý tiền, hủy hợp đồng, ghi nhật ký).
- **16**: cọc, chi tiết cọc, bàn giao, trả xe ghi người thao tác vào nhật ký.
- **Thêm**: nút "Thanh toán tiền mặt" luôn bị từ chối (API bắt gửi `method`). Đã bỏ yêu cầu này ở route tiền mặt.

**Kiểm tra cả luồng** bằng tài khoản nhân viên: đặt xe → xác nhận → lập hợp đồng → giao xe trước khi ký bị chặn → ký → cọc → giao xe → hoàn cọc khi xe đang thuê bị chặn → trả xe đúng hạn (không phí trễ) → thanh toán tiền mặt → đơn và hợp đồng chuyển Hoàn thành. Nhật ký cọc ghi đúng người thao tác.

**Còn lại, chưa sửa:**
- Đơn hoàn tất mà cọc còn dư không tự chuyển sang "Chờ hoàn cọc" như khi hủy đơn; cọc đã trừ hết vào hóa đơn vẫn hiện "Đang giữ cọc".
- Danh sách cọc, hóa đơn theo chi nhánh chỉ lọc theo chi nhánh nhận xe; đơn trả ở chi nhánh khác mở được theo mã nhưng không hiện trong danh sách của chi nhánh trả.
- `GET /payment-gateway/stripe/payment-intent/:id` chưa giới hạn theo chi nhánh.

### Làm lại tính năng hợp đồng

- **Vòng đời**: Chờ ký (`DRAFT`) → Đã ký (`SIGNED`, khi hai bên ký trên màn hình) → Hoàn thành (`COMPLETED`, tự chuyển khi đơn hoàn tất) hoặc Đã hủy (`CANCELLED`, tự chuyển khi hủy đơn). Không đổi trạng thái tay tùy ý được nữa.
- **Đồng bộ với đơn đặt xe**: ngày, xe, giá luôn lấy từ đơn. Hợp đồng chưa ký thì tự cập nhật khi sửa đơn. Hợp đồng đã ký thì không cho sửa ngày, xe, giá của đơn (mục 8).
- **Giao xe** chỉ được khi hợp đồng đã ký.
- **Ký tại quầy**: khung ký tay cho khách và nhân viên. Chữ ký được in vào PDF, kèm thời điểm ký.
- **PDF theo mẫu Việt Nam**: quốc hiệu, căn cứ pháp lý, Bên A/Bên B, Điều 1–3 tạo từ đơn (xe, thời hạn, giá, số tiền bằng chữ), Điều 4–8 điều khoản, chữ ký, số trang. Có watermark "BẢN NHÁP" và "ĐÃ HỦY". PDF được tạo trực tiếp từ dữ liệu khi xem/tải (`GET /contracts/:id/pdf`); bản lưu Cloudinary chỉ để lưu trữ và chạy nền.
- **Cài đặt › Hợp đồng** (admin): thông tin Bên A, điều khoản mặc định, % cọc gợi ý.
- **Danh sách**: tìm theo số hợp đồng, mã đơn, tên/SĐT khách, xe, biển số; lọc theo trạng thái (kèm số lượng) và chi nhánh; phân trang.
- **Khách hàng** tải được hợp đồng của đơn mình ở trang "Đơn của tôi" (`/contracts/mine/booking/:id/pdf`). Payload đơn đặt xe không còn chứa ảnh chữ ký.
- Xóa hợp đồng: chỉ admin, chỉ hợp đồng chưa ký.

Lưu ý: ở máy local key Cloudinary chưa đúng nên bản lưu trữ không upload được; xem và tải PDF vẫn chạy vì được tạo trực tiếp.

## Thứ tự sửa đề xuất

1. Mục 1, 2: chặn các đường làm booking kẹt (sửa nhỏ, ảnh hưởng lớn).
2. Mục 3, 9: quy tắc cọc (hủy có cọc, hoàn khi xe đang thuê).
3. Mục 4: chống thu tiền hai lần trên Stripe.
4. Mục 5, 6, 7: kiểm tra đầu vào khi đặt xe.
5. Mục 8, 10 (sau khi xác nhận thiết kế phân quyền chi nhánh), rồi các mục nhỏ.

Backend hiện chưa có test tự động (0 file `*.spec.ts`). Nên viết test cho từng lỗi trên trước khi sửa, để lỗi không quay lại.

## Đợt ba (17/12/2026)

**Đã sửa**
- Tìm kiếm: Prisma trên MongoDB đưa chữ người dùng gõ thẳng vào `$regex`, nên gõ `(`, `[`, `*` thì lỗi 500, còn `.` khớp mọi ký tự. Sửa một chỗ trong `PrismaService` (escape `contains`/`startsWith`/`endsWith` cho mọi truy vấn); áp dụng cho 60 chỗ tìm kiếm trong 21 module.
- Đặt xe xong, khách bị chuyển tới `/user/bookings/<id>` (trang đặt xe theo slug xe) nên không tìm thấy trang. Giờ chuyển tới `/user/bookings/detail/<id>`; trang đặt xe và `BookingWizard` báo kết quả bằng toast thay cho `alert()`. Trang chi tiết đơn dịch sang tiếng Việt.
- Màn hình nhân viên hiện mã chi nhánh thay vì tên: API thông tin nhân viên trả kèm chi nhánh.

**Test tự động**: `backend/test/unit` có 196 test (đặt xe, hợp đồng, cọc, trả xe, hóa đơn, phân quyền chi nhánh, Stripe), chạy bằng `npx jest` trong `backend`, không cần database.

**Rà soát các module còn lại** (chưa sửa):
- [audit-pricing-loyalty.md](audit-pricing-loyalty.md): khuyến mãi, hội viên, điểm thưởng, bảng giá, marketing — 12 lỗi, 3 nghiêm trọng.
- [audit-vehicle-user-access.md](audit-vehicle-user-access.md): xe, bảo dưỡng, đánh giá, chat, người dùng, dashboard — 20 lỗi, 4 nghiêm trọng (trong đó API công khai lộ CCCD, GPLX, SĐT của khách và lương, CCCD của nhân viên; khách không tự đăng ký được).

## Đợt bốn (17/12/2026): 7 lỗi nghiêm trọng của đợt rà soát ba

Đã sửa cả 7, chi tiết ở từng mục trong hai tài liệu trên:
- Đăng ký tài khoản khách hoạt động lại, tài khoản mới có role `CUSTOMER`.
- Route công khai đánh giá, chi tiết xe, chi tiết chi nhánh không còn trả CCCD, GPLX, SĐT, địa chỉ của khách, booking, hay hồ sơ và lương nhân viên.
- Nhân viên nghỉ việc hoặc bị xóa hồ sơ không đăng nhập được, token cũ mất hiệu lực ngay.
- Gỡ mã khuyến mãi khỏi booking thì bỏ luôn giảm giá của mã.
- Nâng gói hội viên giữ giá trị phần còn lại của gói cũ; đơn gói thấp xác nhận muộn không hạ gói đang chạy.

Kiểm tra: kiểm qua API trên backend local với dữ liệu `[AUDIT-TEST]` (đã xóa hết), thêm 14 test (tổng 210 test, đều qua). Lúc kiểm DB chưa có đánh giá nào, nên phần đánh giá chỉ kiểm được cấu trúc trả về rỗng và qua đọc code.

## Đợt năm (18/12/2026): 25 lỗi trung bình và nhỏ còn lại

Đã sửa 22 lỗi, 3 lỗi sửa một phần. Trạng thái từng lỗi ghi trong bảng tóm tắt của [audit-pricing-loyalty.md](audit-pricing-loyalty.md) và [audit-vehicle-user-access.md](audit-vehicle-user-access.md).

**Chính**
- **Giá:** mỗi ngày tính theo giá ngày thường, cuối tuần, ngày lễ, hoặc theo giờ cho phần lẻ; sau đó áp tối đa một quy tắc giá. Bảng giá đã ngưng thì bị từ chối. Trang đặt xe hiện đúng giá server tính, qua `POST /bookings/quote`. Bảng giá và quy tắc giá có kiểm miền giá trị.
- **Khuyến mãi:**
  - danh sách công khai chỉ hiện mã còn dùng được;
  - mỗi khách dùng một mã một lần;
  - tạo đơn, sửa đơn và báo giá dùng chung một cách tính giảm giá.
- **Đặt xe:**
  - giấy tờ xe phải còn hạn đến ngày trả, kiểm lại khi bàn giao;
  - chi nhánh ngừng hoạt động không nhận đặt xe và xe của chi nhánh đó không hiện cho khách;
  - không đặt được trùng lịch bảo dưỡng.
- **Xe:**
  - trạng thái xe được tính lại từ phiếu bảo dưỡng và từ bàn giao, trả xe;
  - bàn giao chuyển xe sang `RENTED`;
  - trạng thái nhập tay chỉ nhận giá trị hợp lệ;
  - xóa xe, chi nhánh, khách đã có lịch sử thì trả 409 hoặc chuyển sang ngưng dùng, không còn lỗi 500.
- **Dashboard:** không đếm đơn đã hủy; tách "đang thuê" và "sắp nhận xe".
- **Bảo mật:**
  - giới hạn tần suất dùng IP thật, `X-Forwarded-For` chỉ được tin khi đặt `TRUST_PROXY`;
  - giới hạn số lần đăng nhập sai;
  - giấy tờ xe, bài blog nháp, thông báo của người khác không còn công khai;
  - nhật ký audit không lưu mật khẩu hay token;
  - chat: khách chỉ nhắn được cho kênh hỗ trợ.
- **Tài khoản:**
  - quên mật khẩu chạy đủ luồng: link qua email, token dùng một lần, hết hạn sau 1 giờ; đổi mật khẩu thì token đăng nhập cũ mất hiệu lực;
  - vai trò thống nhất ADMIN, EMPLOYEE, CUSTOMER.
- **Điểm thưởng:** tự cộng khi hóa đơn được thanh toán, không cộng trùng, trừ lại khi hoàn tiền. Sửa điểm tay chỉ admin làm được và phải ghi lý do. Route cũ `PATCH /customers/:id/loyalty/:points` sửa điểm mà không ghi sổ, nay đã bỏ.
- **Marketing:**
  - điều kiện phân khúc chỉ nhận một danh sách trường cố định;
  - không chạy một chiến dịch hai lần;
  - `scheduledAt` có tác dụng.
- **Phân trang:** `page` nhỏ hơn 1 được hiểu là 1; `limit` tối đa 1000 cho toàn hệ thống và 100 ở các danh sách công khai.

**Còn lại**
- Đổi điểm chưa thành tiền giảm trên đơn: cần thêm cài đặt quy đổi điểm sang tiền.
- Giới hạn lượt dùng khác nhau cho từng mã khuyến mãi, và cờ khách đồng ý nhận email marketing: đều cần thêm trường vào schema.
- Form admin khuyến mãi và quy tắc giá chưa xóa được ngày kết thúc, giới hạn lượt dùng hay số tiền khi để trống ô; API thì đã làm được.
- Hủy đơn đặt hóa đơn sang `CANCELLED` mà không tính lại, nên một hóa đơn đã trả hết bằng tiền cọc vẫn giữ điểm thưởng.
- 6 dòng nhật ký audit cũ còn chứa hash mật khẩu: chạy `node scripts/scrub-audit-secrets.js --apply` trong `backend` để xóa.
- Lịch xe trống công khai chưa hiện những ngày xe đi bảo dưỡng. Xe đang kẹt ở `MAINTENANCE` mà không có phiếu mở chỉ được sửa khi phiếu của xe thay đổi hoặc admin đặt lại trạng thái.
- Chỉ một xe được để trống slug, do slug có chỉ mục unique.

Kiểm tra: 352 test đều qua, tsc ở backend và frontend sạch. Mỗi lỗi đã được kiểm qua API với dữ liệu `[AUDIT-TEST]`, dữ liệu này đã xóa hết.
