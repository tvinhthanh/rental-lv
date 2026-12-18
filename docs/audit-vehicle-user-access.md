# Rà soát lỗi nghiệp vụ và phân quyền: xe, chi nhánh, bảo dưỡng, đánh giá, chat, thông báo, người dùng, nhân viên, dashboard

Ngày rà soát: 17/12/2026. Phạm vi: `backend/src/modules` gồm vehicle, vehicle-category, vehicle-document, brand, branch, maintenance, review, chat, notification, notification-template, blog, page, lead, partner, tenant, user, auth, employee, customer, settings, dashboard, audit-log, email. Không lặp lại các lỗi đã có trong `docs/business-logic-audit.md`.

**Cách kiểm tra**
- Đọc code controller và service của từng module, đối chiếu với `common/access` và các route trong frontend.
- Các lỗi đánh dấu **[Đã xác nhận API]** được tái hiện trên backend local (port 3001, database Atlas `rental`) bằng tài khoản `admin@rental.com`, `employee1@rental.com` (chi nhánh `…f227`), `customer1@rental.com`, cùng dữ liệu test có ghi chú `[AUDIT-TEST]`: 2 tài khoản, 1 xe, 5 phiếu bảo dưỡng, 2 đánh giá, 1 giấy tờ xe, 2 tin nhắn chat. Toàn bộ dữ liệu test đã bị xóa và đã kiểm tra lại (API trả 404, đếm trong DB bằng 0). Không tạo booking nào, chỉ còn lại các dòng nhật ký audit.
- Các lỗi đánh dấu **[Đọc code]** chưa tái hiện được bằng API, vì DB chưa có dữ liệu phù hợp hoặc phải chờ thời gian.

**Phần đã làm tốt** (không phải lỗi): một booking chỉ có một đánh giá (kiểm tra trước, thêm `@unique` trên `bookingId`), khách chỉ đánh giá được booking `COMPLETED` của chính mình, điểm trung bình tính trong DB và tính lại khi sửa hoặc xóa. Response không chứa hash mật khẩu (`StripSecretsInterceptor`). Quyền lấy từ DB ở mỗi request chứ không lấy từ JWT. Token reset mật khẩu không dùng được làm access token. Lead có giới hạn theo IP socket và phân quyền theo chi nhánh. Bảo dưỡng giới hạn theo chi nhánh. Khách không xem được hồ sơ hay thông báo của người khác.

---

## Tóm tắt

| # | Lỗi | Mức độ | Xác nhận |
|---|-----|--------|----------|
| 1 | Đăng ký tài khoản khách luôn trả 400, nên không ai tự đăng ký được | Nghiêm trọng — **đã sửa** | API |
| 2 | Ai cũng xem được hồ sơ đầy đủ của khách đã đánh giá (CCCD, GPLX, SĐT, địa chỉ, hạn mức) mà không cần đăng nhập | Nghiêm trọng — **đã sửa** | API |
| 3 | `GET /vehicles/:id` và `GET /branches/:id` công khai trả toàn bộ booking, và hồ sơ nhân viên (CCCD, lương) | Nghiêm trọng — **đã sửa** | API |
| 4 | Nhân viên đã nghỉ (`INACTIVE`) hoặc đã bị xóa hồ sơ vẫn giữ quyền nhân viên | Nghiêm trọng — **đã sửa** | API |
| 5 | Vai trò không thống nhất (`STAFF`/`CUSTOMER` và `EMPLOYEE`/`USER`): admin không tạo hay sửa được người dùng từ giao diện | Trung bình — **đã sửa** | API |
| 6 | Chat: khách gửi được tin trực tiếp cho bất kỳ tài khoản nào; tên người gửi luôn là "Người dùng" | Trung bình — **đã sửa** | API |
| 7 | Bảo dưỡng làm xe kẹt ở `MAINTENANCE` hoặc mở xe sai lúc | Trung bình — **đã sửa** | API |
| 8 | Trạng thái xe nhận chuỗi bất kỳ; bàn giao xe không chuyển xe sang `RENTED` | Trung bình — **đã sửa** | API + đọc code |
| 9 | Dashboard đếm cả booking đã hủy, bỏ sót `CONTRACTED`, gộp `CONFIRMED` vào "đang thuê" | Trung bình — **đã sửa** | API |
| 10 | Giới hạn tần suất bị vượt bằng header `X-Forwarded-For` (dò mật khẩu không giới hạn) | Trung bình — **đã sửa** | API |
| 11 | Giấy tờ xe: nhân viên sửa/xóa được giấy tờ xe chi nhánh khác; danh sách giấy tờ công khai | Trung bình — **đã sửa** | API |
| 12 | Hạn giấy tờ chỉ so với hôm nay, không so với thời gian thuê | Trung bình — **đã sửa** | Đọc code |
| 13 | Blog trả bài nháp và hồ sơ đầy đủ của tác giả (nhân viên) công khai; trang tĩnh nháp cũng công khai | Trung bình — **đã sửa** | Đọc code (DB chưa có bài) |
| 14 | Nhân viên xem và xóa được thông báo của bất kỳ ai, kể cả admin | Nhỏ — **đã sửa** | API |
| 15 | Nhân viên đăng được đánh giá cho khách mà không cần booking | Nhỏ — **đã sửa** | API |
| 16 | Xóa xe/chi nhánh/khách đã có lịch sử trả 500; kiểm tra "booking đang hoạt động" khi xóa xe thiếu `CONTRACTED` | Nhỏ — **đã sửa** | API |
| 17 | Chi nhánh đã ngừng hoạt động vẫn nhận đặt xe | Nhỏ — **đã sửa** | Đọc code |
| 18 | Phân trang không có giới hạn trên; `page=0` trả 500 | Nhỏ — **đã sửa** | API |
| 19 | Quên mật khẩu không hoạt động (không có endpoint đặt lại, không gửi email) | Nhỏ / thiếu nghiệp vụ — **đã sửa** | Đọc code |
| 20 | Nhật ký audit lưu hash mật khẩu | Nhỏ — **đã sửa** | Đọc code |

---

## Chi tiết

### 1. Đăng ký tài khoản khách luôn trả 400 — Nghiêm trọng [Đã xác nhận API]

**Đã sửa (17/12/2026):** một DTO đăng ký duy nhất `RegisterCustomerDto` (email, mật khẩu, tên, SĐT `0xxxxxxxxx`, địa chỉ); tài khoản mới có role `CUSTOMER`; form đăng ký kiểm SĐT giống backend và không gửi `role`. Trong DB còn 1 tài khoản role `USER` tạo từ trước, chưa chuyển.

**Vị trí:** `backend/src/modules/auth/auth.controller.ts:28` (`register(@Body() dto: RegisterDto, @Body() cusDto: CustomerDTO)`), `backend/src/modules/auth/dto/user.dto.ts` (`CustomerDTO` không có decorator nào), `backend/src/main.ts:31-33` (`whitelist: true`, `forbidUnknownValues: true`); `backend/src/modules/auth/auth.service.ts:86` (`role: 'USER'`).

**Mô tả:** `ValidationPipe` kiểm tra cả hai tham số `@Body()`. `CustomerDTO` là class không có metadata của class-validator. Với `forbidUnknownValues: true`, class-validator từ chối với lỗi "an unknown value was passed to the validate function", nên mọi request đăng ký đều bị chặn, kể cả payload chỉ có email và mật khẩu. Kể cả khi qua được bước này, `whitelist` cũng sẽ xóa hết `fullName`, `phone` và các trường không có decorator, nên hồ sơ khách tạo ra sẽ rỗng.

Có thêm một lỗi đi kèm: tài khoản tạo qua đăng ký được gán `role: 'USER'`, còn seed, `UserService.create` và chat đều dùng `CUSTOMER`. Frontend `components/chat/CustomerChatWidget.tsx:111` ẩn chat khi `role !== 'CUSTOMER'`, `components/layouts/header.tsx:69` cũng chỉ xử lý `CUSTOMER`, và `chat.service.ts:48` chỉ nhận ra khách qua `senderRole === 'CUSTOMER'`. Sau khi sửa lỗi đăng ký, khách mới sẽ không có chat và tin nhắn của họ không hiện ở danh sách hội thoại của nhân viên.

**Tái hiện:** `POST /api/auth/register {email, password:"abcdef12", name}` → **400** `["an unknown value was passed to the validate function"]`. Payload đầy đủ (`fullName`, `phone`) cũng cho cùng kết quả. Form đăng ký frontend (`services/auth.service.ts:54`) gọi đúng endpoint này.

**Cách sửa đề xuất:** Dùng một DTO đăng ký duy nhất có decorator cho mọi trường của khách (`@IsString() @IsOptional()`…, `phone` dùng `@Matches(/^0\d{9}$/)` như `CreateCustomerDto`). Bỏ `@Body()` thứ hai. Gán `role: 'CUSTOMER'` cho thống nhất (xem lỗi 5) và chuyển các tài khoản `USER` hiện có sang `CUSTOMER`.

### 2. Ai cũng xem được hồ sơ đầy đủ của khách đã đánh giá — Nghiêm trọng [Đã xác nhận API]

**Đã sửa (17/12/2026):** route đánh giá và trang xe theo slug chỉ trả `fullName`, `avatarUrl` của người đánh giá; booking chỉ còn `id`. Trang xe không còn hiện mã booking.

**Vị trí:** `backend/src/modules/review/review.service.ts:34, :66` (`include: { customer: true, booking: true }`), `backend/src/modules/review/review.controller.ts` (`GET /reviews`, `GET /reviews/:id` không có guard), `backend/src/modules/vehicle/vehicle.service.ts:154-157` (`findBySlug` → `reviews.include.customer: true, booking: true`).

**Mô tả:** Ba route công khai trả nguyên bản ghi `Customer` của người đánh giá: `fullName, phone, email, address, dateOfBirth, nationalId, driverLicenseNo, driverLicenseExpiry, totalSpent, creditLimit, taxCode, userId…`. `GET /reviews/:id` trả thêm cả booking (mã booking, số tiền, ghi chú). Trang chi tiết xe theo slug là trang công khai, nên dữ liệu này nằm trong mọi lượt xem trang xe và còn bị cache 5 phút trong Redis.

**Tái hiện:** customer1 đánh giá một booking COMPLETED (`[AUDIT-TEST]`). Không đăng nhập: `GET /reviews?bookingId=…` → `items[0].customer` có các khóa `nationalId, driverLicenseNo, phone, address, creditLimit…`. `GET /reviews/:id` → `booking` có `totalAmount, note, cancelReason`. `GET /vehicles/slug/:slug` → `reviews[].customer` có cùng bộ trường. Đánh giá test đã bị xóa.

**Cách sửa đề xuất:** Ở các route công khai, chỉ `select` những gì cần hiển thị: `customer: { select: { fullName: true, avatarUrl: true } }` (có thể che bớt tên), bỏ `booking` hoặc chỉ giữ `pickupDate`. Không đưa `customer`/`booking` đầy đủ vào `findBySlug`.

### 3. `GET /vehicles/:id` và `GET /branches/:id` công khai lộ booking và hồ sơ nhân viên — Nghiêm trọng [Đã xác nhận API]

**Đã sửa (17/12/2026):** `GET /vehicles/:id` không còn `bookings`, `maintenances`, chỉ có 20 đánh giá mới nhất với tên người đánh giá; `GET /branches/:id` chỉ kèm danh sách xe. Frontend không dùng các phần đã bỏ.

**Vị trí:** `backend/src/modules/vehicle/vehicle.service.ts:112-120` (`findOne` → `bookings: true, maintenances: true`), `backend/src/modules/branch/branch.service.ts:57-63` (`findOne` → `employees: true, bookings: true`); hai controller không gắn guard cho route GET.

**Mô tả:** Không cần đăng nhập vẫn lấy được:
- mọi booking của một xe hoặc một chi nhánh: `bookingCode, customerId, pickupDate/returnDate, totalAmount, discountAmount, note, cancelReason`. Có mã booking và `customerId` thì có thể dò thêm ở các route khác, và có thể biết lịch xe vắng mặt;
- hồ sơ nhân viên của chi nhánh: `fullName, phone, email, nationalId, salary, hireDate, userId`.

**Tái hiện:** Không đăng nhập: `GET /vehicles/<id>` → `bookings` có 31 phần tử, đủ các khóa nêu trên. `GET /branches/6b2113918e144d2213e7f229` → 31 booking. `GET /branches/6b2113918e144d2213e7f227` → `employees[0]` có `nationalId, salary, phone`.

**Cách sửa đề xuất:** Route công khai chỉ trả dữ liệu hiển thị (xe: thông tin, giá, ảnh, lịch bận dạng khoảng ngày; chi nhánh: tên, địa chỉ, giờ mở cửa). Chuyển phần kèm booking/nhân viên/bảo dưỡng sang một route `@Staff()` riêng có giới hạn chi nhánh.

### 4. Nhân viên đã nghỉ hoặc đã bị xóa hồ sơ vẫn giữ quyền nhân viên — Nghiêm trọng [Đã xác nhận API]

**Đã sửa (17/12/2026):** tài khoản `EMPLOYEE` chỉ đăng nhập và dùng token được khi có hồ sơ nhân viên `ACTIVE` (kiểm ở đăng nhập và ở mỗi request, nên token cũ cũng mất hiệu lực ngay). Xóa hồ sơ nhân viên khóa luôn tài khoản. Phân quyền chi nhánh chỉ tính hồ sơ `ACTIVE`.

**Vị trí:** `backend/src/modules/employee/employee.service.ts:88-110` (`update`/`delete` chỉ sửa bảng Employee), `backend/src/modules/auth/strategies/jwt.strategy.ts` (chỉ kiểm tra `user.isActive`), `backend/src/common/access/decorators.ts` (`@Staff()` chỉ xem `user.role`).

**Mô tả:** Cho nhân viên nghỉ (`status: 'INACTIVE'`) hoặc xóa hồ sơ Employee không đụng tới `User.role` hay `User.isActive`. Tài khoản vẫn đăng nhập được với role `EMPLOYEE`. Mọi route chỉ dùng `@Staff()` mà không giới hạn chi nhánh vẫn mở cho tài khoản đó: danh sách toàn bộ khách hàng (có CCCD, GPLX), danh sách nhân viên, lead, hội thoại chat, thông báo của người khác. `INACTIVE` còn giữ cả quyền theo chi nhánh, vì `staffBranchId` không xem `employee.status`.

**Tái hiện:** Admin tạo nhân viên test (`POST /auth/create-employee`), rồi `PUT /employees/:id {status:"INACTIVE"}` → đăng nhập vẫn được. `GET /customers`, `/maintenance`, `/leads` → **200**. Tiếp theo `DELETE /employees/:id` → đăng nhập vẫn được, role `EMPLOYEE`. `GET /customers`, `/employees`, `/leads`, `/chat/conversations`, `/notifications?userId=<admin>` → **200**. Chỉ route có giới hạn chi nhánh (`/maintenance`) trả 403. Tài khoản test đã bị xóa.

**Cách sửa đề xuất:** Khi nhân viên chuyển sang `INACTIVE` hoặc bị xóa, đặt `User.isActive = false` (hoặc hạ role) trong cùng transaction. `staffBranchId` từ chối nhân viên không `ACTIVE`. Tốt nhất là `@Staff()` cũng đòi có hồ sơ Employee `ACTIVE` với role `EMPLOYEE`.

### 5. Vai trò không thống nhất: admin không tạo hay sửa được người dùng — Trung bình [Đã xác nhận API]

**Vị trí:** `backend/src/modules/user/dto/create-user.dto.ts:15`, `update-user.dto.ts:16`, `update-role.dto.ts:4`, `user-query.dto.ts:9` (`@IsEnum(['ADMIN','STAFF','CUSTOMER'])`); `user.service.ts:84`; frontend `app/(admin-group)/admin/users/_components/user-modal.tsx:125-127` (gửi `ADMIN`/`EMPLOYEE`/`USER`).

**Mô tả:** Cả hệ thống dùng `ADMIN`, `EMPLOYEE`, `CUSTOMER` (đăng ký dùng `USER`, xem lỗi 1), nhưng DTO của module user chỉ nhận `STAFF` và `CUSTOMER`. Vì vậy:
- trang quản trị người dùng gửi `EMPLOYEE` hoặc `USER` thì nhận 400, nên không tạo hay sửa được người dùng;
- `PATCH /users/:id/role` không cấp được quyền nhân viên. Nếu admin chọn `STAFF` thì tài khoản mất quyền, vì không guard nào biết `STAFF`;
- `GET /users?role=EMPLOYEE` trả 400, không lọc được nhân viên.

**Tái hiện:** `POST /users {role:"EMPLOYEE"}` → **400** "role must be one of the following values". `PUT /users/:id {role:"USER"}` → **400**. `GET /users?role=EMPLOYEE` → **400**.

**Cách sửa đề xuất:** Khai báo một hằng `ROLES = ['ADMIN','EMPLOYEE','CUSTOMER']` dùng chung cho DTO, guard và frontend. Bỏ `STAFF`/`USER`. Khi đổi role sang hoặc từ `EMPLOYEE`, tạo hoặc khóa hồ sơ Employee tương ứng.

### 6. Chat: khách gửi được tin trực tiếp cho bất kỳ tài khoản nào — Trung bình [Đã xác nhận API]

**Vị trí:** `backend/src/modules/chat/chat.gateway.ts:101-127` (`send_message` nhận `receiverId` tùy ý từ mọi người dùng), `:50` (`name = payload.name || 'Người dùng'`, JWT không có `name`).

**Mô tả:** Kênh chat được thiết kế là khách ↔ bộ phận hỗ trợ, nhưng gateway lưu và chuyển tin tới bất kỳ `receiverId` nào mà không kiểm tra. Một khách nhắn được riêng cho khách khác hoặc cho từng nhân viên, và tin hiện trong `GET /chat/history` của người nhận như tin hỗ trợ. Kẻ xấu có thể dùng cách này để lừa đảo (giả làm nhân viên). `content` cũng không được kiểm tra kiểu hay độ dài. Ngoài ra `senderName` luôn là "Người dùng" vì JWT không chứa `name`, nên nhân viên không biết ai đang nhắn.

**Tái hiện:** Tài khoản khách test kết nối socket `/notifications`, gửi `send_message {receiverId: <userId của customer1>, content: "[AUDIT-TEST] DM…"}`. Sau đó `GET /chat/history` của customer1 có tin này. Cả hai tin echo về đều có `senderName: "Người dùng"`. Tin test đã bị xóa khỏi DB.

**Cách sửa đề xuất:** Khách thì luôn đặt `receiverId = null` (gửi tới kênh hỗ trợ). Chỉ nhân viên hoặc admin được đặt `receiverId`, và chỉ tới tài khoản khách. Kiểm tra `content` là chuỗi, có trần độ dài. Lấy tên người gửi từ DB (User/Customer) khi kết nối.

### 7. Bảo dưỡng làm xe kẹt ở `MAINTENANCE` hoặc mở xe sai lúc — Trung bình [Đã xác nhận API]

**Vị trí:** `backend/src/modules/maintenance/maintenance.service.ts:94-97` (`create` luôn đặt xe `MAINTENANCE`), `:110-134` (`update`/`delete` không đụng tới xe), `:164-185` (`completeMaintenance` luôn đặt xe `AVAILABLE`).

**Mô tả:**
- Tạo phiếu nào cũng chuyển xe sang `MAINTENANCE` ngay, kể cả phiếu ghi lại lần bảo dưỡng đã xong trong quá khứ (`status: DONE`) và phiếu hẹn ở tương lai. Xe bị chặn đặt từ hôm nay chứ không phải từ ngày bảo dưỡng.
- Xóa phiếu, hoặc sửa phiếu sang `DONE` qua `PUT`, không trả xe về trạng thái cũ, nên xe kẹt `MAINTENANCE`. Muốn gỡ phải nhờ admin sửa trạng thái xe.
- `complete` luôn đặt `AVAILABLE`, kể cả khi xe còn phiếu khác đang mở, hoặc trước đó xe đang `UNAVAILABLE` hay đang cho thuê.
- Tạo phiếu không kiểm tra booking đã có trong khoảng thời gian bảo dưỡng, nên booking đã ký vẫn chạy trên xe đang bảo dưỡng.

**Tái hiện** (xe test `[AUDIT-TEST]` ở chi nhánh của employee1):
- A: tạo phiếu `DONE` ngày 10/01/2026 → xe `MAINTENANCE`. Xóa phiếu → xe vẫn `MAINTENANCE`.
- B: tạo phiếu ngày 01/06/2027 → xe `MAINTENANCE` ngay hôm nay. `PUT {status:"DONE"}` → xe vẫn `MAINTENANCE`.
- C: hai phiếu đang mở, hoàn tất một phiếu → xe `AVAILABLE` trong khi phiếu kia còn `PENDING`.
- D: admin đặt xe `UNAVAILABLE`, hoàn tất phiếu → xe thành `AVAILABLE`.

Xe và các phiếu test đã bị xóa.

**Cách sửa đề xuất:** Coi trạng thái `MAINTENANCE` là kết quả suy ra: xe ở `MAINTENANCE` khi và chỉ khi có phiếu `PENDING`/`IN_PROGRESS` với `maintenanceDate <= now`. Tính lại sau mỗi lần tạo, sửa, xóa hoặc hoàn tất. Khi hết phiếu mở thì trả về trạng thái trước đó (lưu `previousStatus`), không gán cứng `AVAILABLE`. Phiếu tương lai nên chặn đặt xe theo khoảng ngày trong `checkVehicleAvailable`, không đổi trạng thái xe. Cảnh báo hoặc chặn khi trùng booking đang hoạt động.

### 8. Trạng thái xe nhận chuỗi bất kỳ; bàn giao không chuyển xe sang `RENTED` — Trung bình [Đã xác nhận API + Đọc code]

**Vị trí:** `backend/src/modules/vehicle/vehicle.controller.ts:41-44` (`@Body() body: { status: string }`, không có DTO), `vehicle.service.ts:317-328`, `create-vehicle.dto.ts:50`; `backend/src/modules/handover/handover.service.ts:94` (chỉ đổi booking sang `ONGOING`); `dashboard.service.ts:150-151`.

**Mô tả:** `PATCH /vehicles/:id/status` lưu chuỗi bất kỳ. Trạng thái lạ như `BANANA` không nằm trong danh sách xe không cho thuê, nên xe vẫn đặt được nhưng các màn hình lọc theo trạng thái không hiện xe đó. Ngoài ra không có chỗ nào đặt xe sang `RENTED`: bàn giao chỉ đổi booking. Vì vậy `vehicle.status` không phản ánh xe đang ở ngoài, dashboard `rentedVehicles` luôn bằng 0 và `availableVehicles` đếm cả xe đang cho thuê. Admin cũng đặt được `AVAILABLE` cho xe đang thuê, hoặc `MAINTENANCE` cho xe đang có booking ký rồi.

**Tái hiện:** `PATCH /vehicles/<xe test>/status {status:"BANANA"}` → 200, xe có `status: "BANANA"`. `GET /dashboard/stats` → `rentedVehicles: 0`. Trong DB chỉ có 3 trạng thái `AVAILABLE/MAINTENANCE/UNAVAILABLE`, không xe nào `RENTED`, dù đã có 10 booking hoàn tất đi qua bàn giao.

**Cách sửa đề xuất:** Thêm DTO `@IsIn(['AVAILABLE','UNAVAILABLE','MAINTENANCE','INACTIVE','RETIRED'])` và chặn đổi trạng thái tay khi xe đang có booking `ONGOING`. Chuyển xe sang `RENTED` trong transaction bàn giao, trả về `AVAILABLE` trong transaction trả xe. Nếu không muốn lưu thì tính "đang thuê" từ booking `ONGOING` trên dashboard.

### 9. Dashboard đếm cả booking đã hủy và bỏ sót `CONTRACTED` — Trung bình [Đã xác nhận API]

**Vị trí:** `backend/src/modules/dashboard/dashboard.service.ts:93-97` và `:147` (`totalBookings` đếm mọi trạng thái, `ongoingBookings = ongoing + confirmed`), `:111-115` (`bookingsByMonth` không lọc trạng thái).

**Mô tả:** "Tổng booking" và biểu đồ booking theo tháng tính cả booking `CANCELLED`, kể cả các booking tự hủy sau 30 phút giữ chỗ. Trong DB hiện tại có 21/31 booking đã hủy, nên số liệu bị thổi lên gấp 3 lần. `CONTRACTED` không nằm trong ô nào. `CONFIRMED` (chưa giao xe) lại được cộng vào "đang thuê".

**Tái hiện:** `GET /dashboard/stats` → `totalBookings: 31`, `completedBookings: 10`. `GET /bookings?status=CANCELLED` → `total: 21`, `COMPLETED` → 10, các trạng thái khác → 0.

**Cách sửa đề xuất:** Trả số theo từng trạng thái (`groupBy status`). "Tổng booking" và `bookingsByMonth` loại `CANCELLED` (hoặc tách riêng tỷ lệ hủy). "Đang thuê" = `ONGOING`, "sắp giao" = `CONFIRMED + CONTRACTED`.

### 10. Giới hạn tần suất bị vượt bằng `X-Forwarded-For` — Trung bình [Đã xác nhận API]

**Vị trí:** `backend/src/common/guards/rate-limit.guard.ts:16` (`request.headers['x-forwarded-for'] || request.socket.remoteAddress`).

**Mô tả:** Khóa đếm của guard toàn cục lấy từ header do client tự đặt. Mỗi request đổi giá trị `X-Forwarded-For` là có bộ đếm mới, nên giới hạn 100 request/phút vô tác dụng, kể cả với `POST /auth/login`. Login không có giới hạn riêng hay khóa tài khoản, nên dò mật khẩu không bị chặn. Module lead đã xử lý đúng chuyện này (dùng `req.socket.remoteAddress`); guard toàn cục thì chưa. Ngược lại, kẻ xấu cũng có thể đặt `X-Forwarded-For` trùng IP của người khác để làm người đó bị 429.

**Tái hiện:** Gửi 105 `GET /settings/public` với `X-Forwarded-For: audit-v-fake-1` → request thứ 99 trở đi nhận **429**. Ngay sau đó gửi 1 request với `X-Forwarded-For: audit-v-fake-2` → **200**.

**Cách sửa đề xuất:** Dùng `req.ip` với `app.set('trust proxy', <số proxy thật>)`, hoặc chỉ đọc `X-Forwarded-For` khi request đến từ proxy tin cậy. Thêm giới hạn riêng cho `/auth/login` và `/auth/forgot-password` theo IP và theo email (ví dụ 5 lần sai trong 15 phút).

### 11. Giấy tờ xe: nhân viên thao tác được xe chi nhánh khác; danh sách giấy tờ công khai — Trung bình [Đã xác nhận API]

**Vị trí:** `backend/src/modules/vehicle-document/vehicle-document.controller.ts:12-20` (GET không có guard), `:22-38` (`@Staff()` nhưng không gọi `assertVehicleInStaffBranch`); `vehicle-document.service.ts:110-140`.

**Mô tả:** Nhân viên chi nhánh A tạo, sửa và xóa được giấy tờ của xe chi nhánh B, trong khi bảo dưỡng và booking đã giới hạn theo chi nhánh. Giấy tờ quyết định xe có hiện cho khách hay không, nên xóa `REGISTRATION`/`INSURANCE` sẽ làm xe chi nhánh khác biến khỏi trang khách, còn sửa `expiresAt` thì xe hết hạn lại hiện ra. Ngoài ra `GET /vehicle-documents` và `/:id` công khai trả số đăng kiểm, số hợp đồng bảo hiểm, `fileUrl` (ảnh giấy tờ) và ghi chú nội bộ. `PUT` cũng không xóa được `expiresAt` (giá trị rỗng bị bỏ qua).

**Tái hiện:** employee1 (chi nhánh `…f227`) `POST /vehicle-documents {vehicleId: <xe chi nhánh khác>, docType: "AUDIT_TEST"}` → **201**, rồi `DELETE` → **200**. Không đăng nhập: `GET /vehicle-documents` → 200, 22 bản ghi với `number, fileUrl, notes`.

**Cách sửa đề xuất:** Ở create gọi `assertVehicleInStaffBranch(user, dto.vehicleId)`, ở update/delete gọi với `vehicleId` của giấy tờ. GET chuyển sang `@Staff()` có giới hạn chi nhánh. Nếu khách cần biết xe "đủ giấy tờ" thì trả một cờ boolean trên xe.

### 12. Hạn giấy tờ chỉ so với hôm nay, không so với thời gian thuê — Trung bình [Đọc code]

**Vị trí:** `backend/src/common/utils/vehicle-document-checker.ts:28-37` (`doc.expiresAt < now`, `documents.find` lấy bản đầu tiên); gọi từ `booking.service.ts:203, :345`. Bàn giao (`handover.service.ts`) không kiểm tra lại.

**Mô tả:** Khi đặt xe, giấy tờ chỉ cần còn hạn ở thời điểm đặt. Khách đặt hôm nay cho chuyến đi tháng sau vẫn được nhận dù bảo hiểm hết hạn tuần sau, và khi bàn giao cũng không ai kiểm tra lại, nên xe chạy khi đã hết bảo hiểm hoặc đăng kiểm. Thêm nữa, nếu xe có cả giấy cũ (đã hết hạn) và giấy mới cùng loại, `find` có thể lấy bản cũ và báo xe thiếu giấy tờ, trong khi `documentReadyVehicleIds` lại coi xe đủ. Danh sách và lúc đặt xe cho kết quả khác nhau.

**Tái hiện:** (cần dữ liệu) Xe có `INSURANCE.expiresAt` = 5 ngày nữa → `POST /bookings` với `pickupDate` = 10 ngày nữa được chấp nhận, rồi bàn giao cũng được.

**Cách sửa đề xuất:** Truyền `returnDate` vào checker và đòi `expiresAt >= returnDate`. Với mỗi loại giấy, xét bản có `expiresAt` muộn nhất (hoặc "bất kỳ bản nào còn hạn"). Kiểm tra lại khi bàn giao xe.

### 13. Blog lộ bài nháp và hồ sơ tác giả; trang tĩnh nháp công khai — Trung bình [Đọc code]

**Vị trí:** `backend/src/modules/blog/blog.service.ts:136, :148, :168` (`if (query.status) …`, `author: true`), `backend/src/modules/page/page.service.ts:36, :57-60`; các route GET không có guard.

**Mô tả:** `GET /blog/posts` không có `status` thì trả mọi bài, kể cả `DRAFT`. Bài đang soạn công khai ngay, và `?status=DRAFT` lọc riêng ra được. `author: true` trả nguyên bản ghi Employee của tác giả (`nationalId, salary, phone, email, userId`). `GET /pages` và `/pages/:id` cũng trả trang `DRAFT`.

**Tái hiện:** DB hiện chưa có bài viết hay trang nháp nào (`GET /blog/posts` → `total: 0`), nên chưa tái hiện được. Khi có bài, gọi `GET /blog/posts?status=DRAFT` mà không đăng nhập sẽ thấy bài nháp và `author.salary`.

**Cách sửa đề xuất:** Route công khai luôn lọc `status: 'PUBLISHED'`. Quản trị dùng route `@AdminOnly()` riêng (hoặc chỉ cho đọc nháp khi có token admin). `author: { select: { fullName: true, avatarUrl: true, bio: true } }`.

### 14. Nhân viên xem và xóa được thông báo của bất kỳ ai — Nhỏ [Đã xác nhận API]

**Vị trí:** `backend/src/modules/notification/notification.controller.ts:19` (staff được truyền `userId` tùy ý), `:55-58` (`delete` dùng `findOneFor`, mà staff thì luôn qua); `notification.service.ts:114-118`. Thêm `POST /notifications` (`@Staff()`) gửi được thông báo tới bất kỳ tài khoản nào.

**Mô tả:** Nhân viên (không giới hạn chi nhánh) đọc được thông báo của admin và của khách chi nhánh khác, xóa được thông báo của người khác, và gửi thông báo tùy ý tới mọi tài khoản (có thể dùng để lừa khách).

**Tái hiện:** employee1 `GET /notifications?userId=<id admin>` → **200** (hiện admin chưa có thông báo nào nên `total: 0`, nhưng route không chặn). Tài khoản nhân viên đã bị xóa hồ sơ cũng nhận 200 (lỗi 4).

**Cách sửa đề xuất:** Chỉ admin được xem hoặc xóa thông báo của người khác. Nhân viên chỉ xem của mình (hoặc của khách thuộc chi nhánh). Xóa chỉ cho người nhận hoặc admin.

### 15. Nhân viên đăng được đánh giá cho khách mà không cần booking — Nhỏ [Đã xác nhận API]

**Vị trí:** `backend/src/modules/review/review.controller.ts:22-29` (staff bỏ qua mọi kiểm tra), `review.service.ts:75-97` (chỉ kiểm tra khi có `bookingId`).

**Mô tả:** Nhân viên tạo được bao nhiêu đánh giá tùy ý cho bất kỳ khách và xe nào mà không cần booking. Đánh giá hiện công khai dưới tên khách và kéo điểm trung bình của xe lên hoặc xuống. Ràng buộc "mỗi booking một đánh giá" cũng không áp dụng cho các đánh giá này.

**Tái hiện:** employee1 `POST /reviews {customerId, vehicleId, rating:1}` (không có `bookingId`) → **201**, và `rating`/`reviewCount` của xe đổi theo. Đã xóa.

**Cách sửa đề xuất:** Luôn đòi `bookingId` của booking `COMPLETED`. Nếu cần nhập hộ khách thì chỉ admin được làm, đánh dấu `source: 'STAFF'`.

### 16. Xóa xe/chi nhánh/khách đã có lịch sử trả 500 — Nhỏ [Đã xác nhận API]

**Vị trí:** `backend/src/modules/vehicle/vehicle.service.ts:330-364` (kiểm tra `['PENDING','CONFIRMED','ONGOING']`, thiếu `CONTRACTED`), `branch.service.ts:134-137`, `customer.service.ts:196-201`, `vehicle-category.service.ts:123-126`, `vehicle-brand.service.ts:149-155`; `common/filters/prisma-exception.filter.ts` không xử lý P2014.

**Mô tả:** Prisma trên MongoDB giả lập ràng buộc quan hệ (mặc định `Restrict`). Xóa xe còn giấy tờ, phiếu bảo dưỡng, đánh giá hay booking cũ, xóa chi nhánh còn xe hay booking, xóa khách còn booking: tất cả ném P2014. Filter chưa ánh xạ lỗi này nên trả **500** "Internal server error", và frontend không biết lý do. Dữ liệu không hỏng, nhưng thực tế không xóa được xe hay chi nhánh nào đã từng hoạt động, và cũng không có trạng thái "ngừng sử dụng" chính thức cho xe. Câu kiểm tra "booking đang hoạt động" khi xóa xe còn thiếu `CONTRACTED` (khác với `BookingService.ACTIVE_STATUSES`).

**Tái hiện:** Xe test có 5 phiếu bảo dưỡng → `DELETE /vehicles/:id` → **500**. Sau khi xóa hết phiếu → 200.

**Cách sửa đề xuất:** Dùng xóa mềm: xe `RETIRED`, chi nhánh `isActive=false`, khách ẩn danh. Kiểm tra quan hệ trước khi xóa và trả 409 kèm lý do. Ánh xạ P2014/P2003 sang 409 trong `PrismaExceptionFilter`. Dùng `BookingService.ACTIVE_STATUSES` trong `vehicle.delete`.

### 17. Chi nhánh đã ngừng hoạt động vẫn nhận đặt xe — Nhỏ [Đọc code]

**Vị trí:** `backend/src/modules/branch/branch.service.ts:123-132` (`deactivate` chỉ đặt `isActive=false`); `booking.service.ts` (`resolveBranches` và `create` không kiểm tra `branch.isActive`); `vehicle.service.ts:40-104` (danh sách xe không lọc theo chi nhánh đang hoạt động).

**Mô tả:** Sau khi ngừng một chi nhánh, xe của chi nhánh đó vẫn hiện cho khách và vẫn đặt được, kể cả khi chọn chi nhánh này làm nơi trả xe.

**Cách sửa đề xuất:** Kiểm tra `isActive` của chi nhánh nhận và chi nhánh trả trong `resolveBranches`. Lọc xe theo `branch: { isActive: true }` ở route công khai. Khi ngừng chi nhánh, cảnh báo nếu còn booking đang hoạt động.

### 18. Phân trang không có giới hạn trên; `page=0` trả 500 — Nhỏ [Đã xác nhận API]

**Vị trí:** `const limit = Number(query.limit) || 20` hoặc `> 0 ? … : 20` (không có `Math.min`) ở `user.service.ts:26-28`, `audit-log.service.ts:33`, `vehicle-document.service.ts:30-31`, `review.service.ts:17`, `notification.service.ts:20`, `blog.service.ts:29, :125`, `page.service.ts:25`, `branch.service.ts:18`, `brand/vehicle-brand.service.ts:17`, `employee.service.ts:18`, `maintenance.service.ts:17`, `partner.service.ts:25`, `notification-template.service.ts:25`. Ngoài ra `chat.service.ts:40-44` (`getConversations` đọc toàn bộ tin nhắn).

**Mô tả:** Không cần đăng nhập vẫn gọi được `?limit=100000` trên các route công khai (`/reviews`, `/vehicle-documents`, `/blog/posts`, `/branches`) để kéo toàn bộ bảng, kèm các trường nhạy cảm ở lỗi 2, 3 và 11. `user.service` không chặn `page<=0`, nên `skip` âm làm Prisma ném lỗi, trả 500.

**Tái hiện:** Không đăng nhập: `GET /vehicle-documents?limit=100000` → trả cả 22/22 bản ghi. Admin: `GET /users?page=0` → **500**.

**Cách sửa đề xuất:** Viết một helper `paginate(query, { max: 100 })` dùng chung: `page = max(1, …)`, `limit = clamp(1, 100)`, và dùng `@IsInt() @Min(1) @Max(100)` trong DTO. `getConversations` nên gom nhóm trong DB (`$group` theo khách, lấy tin cuối) và có phân trang.

### 19. Quên mật khẩu không hoạt động — Nhỏ / thiếu nghiệp vụ [Đọc code]

**Vị trí:** `backend/src/modules/auth/auth.service.ts` (`forgotPassword`: tạo token rồi bỏ đi, `void resetToken`, không gửi email), `auth.controller.ts` (không có endpoint đặt lại mật khẩu; `dto/reset-password.dto.ts` không được dùng; bảng `PasswordResetToken` không được ghi).

**Mô tả:** Người dùng luôn nhận thông báo "đã gửi link đặt lại" nhưng không có email nào được gửi, và cũng không có route nào nhận token để đặt mật khẩu mới. Khách quên mật khẩu chỉ còn cách nhờ admin. Đổi mật khẩu cũng không thu hồi JWT đang có (hiệu lực 1 ngày).

**Cách sửa đề xuất:** Lưu hash của token ngẫu nhiên vào `PasswordResetToken` (hạn 1 giờ, dùng một lần), gửi email qua `EmailService`, thêm `POST /auth/reset-password {token, newPassword}`, xóa token sau khi dùng. Lưu `passwordChangedAt` và từ chối JWT phát hành trước thời điểm đó.

### 20. Nhật ký audit lưu hash mật khẩu — Nhỏ [Đọc code]

**Vị trí:** `backend/src/modules/user/user.service.ts:88` (`audit.log(…, 'CREATE', 'User', user.id, user)`), `:113-116` (`before`/`after` là bản ghi User đầy đủ).

**Mô tả:** Hash bcrypt của mật khẩu được ghi vào `AuditLog.metadata`. Interceptor chỉ xóa trường `password` trong response, còn dữ liệu trong DB, bản backup hoặc ai có quyền đọc collection vẫn thấy hash (và đổi mật khẩu bằng `PUT /users/:id` để lại cả hash cũ lẫn hash mới).

**Cách sửa đề xuất:** Không log nguyên entity. Chỉ log các trường đã đổi, và bỏ `password` (dùng chung hàm `strip` của interceptor trong `AuditLogService.log`). Xóa trường này khỏi các bản ghi audit cũ bằng script migration.
