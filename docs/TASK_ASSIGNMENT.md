# Phân công công việc nhóm — Dự án CRM No3 (SaaS)

Tài liệu phân chia công việc cho 3 thành viên phát triển song song trên monorepo `team_18_no_3` (`final-api/` + `frontend/`), bám sát đặc tả kỹ thuật tại [No3_quan_ly_khach_hang_crm.md](No3_quan_ly_khach_hang_crm.md) và bản mẫu giao diện [No3_quan_ly_khach_hang_crm.html](No3_quan_ly_khach_hang_crm.html).

---

## 1. Tổng quan phân công & Cân bằng khối lượng

| Thành viên | Nhánh Git | Số file phụ trách | Phạm vi đảm nhiệm chính |
|---|---|---:|---|
| **Nhóm trưởng** | `feature/core-auth-report` | **25 file** (14 BE + 11 FE) | Hạ tầng kết nối/Auth/SMTP, Đăng nhập/Đăng ký/Kích hoạt/Quên MK (`No1`, `No3`, `No4`), Batch CLI (`BATCH`), Import CSV 3 bước (`No10`), Báo cáo KPI & 4 biểu đồ Chart.js (`No14`) |
| **Thành viên 2** | `feature/customers-admin` | **22 file** (10 BE + 12 FE) | Quản lý Khách hàng, Chi tiết & Lịch sử chăm sóc popup, Export CSV (`No6`–`No9`), Quản lý User Admin (`No1` Admin Home, `No2`), Helper & UI Components dùng chung |
| **Thành viên 3** | `feature/orders-profile` | **20 file** (8 BE + 12 FE) | Quản lý Đơn hàng & tự chuyển Lead → Khách hàng (`No11`–`No13`), Trang chủ User & Nhắc việc (`No1` User Home), Hồ sơ & Đổi mật khẩu (`No5`), Database SQL & Giao diện CSS chung |

---

## 2. Công việc chốt khung Ngày 1 (Merge vào `main` trước khi tách nhánh)

Mỗi thành viên hoàn thiện phần nền của mình (không đụng file nhau) rồi merge vào `main` để cả 3 tách nhánh code song song:

- **Nhóm trưởng:**
  - `final-api/app/common/{db.php, auth.php, mail.php, response.php}`: Kết nối PDO + load `.env`, middleware kiểm tra `$_SESSION['admin']` / `$_SESSION['user']` + đọc lại `users.status` mỗi request, cấu hình PHPMailer SMTP, chuẩn JSON response dùng chung.
  - `frontend/src/api/axiosClient.js`, `frontend/src/context/AuthContext.jsx`, `frontend/src/components/layout/ProtectedRoute.jsx`.
- **Thành viên 2:**
  - `final-api/app/common/helpers.php`: Chuẩn hóa SĐT, chống CSV injection (`=`, `+`, `-`, `@`), hàm sinh mã `KHxxxxx` / `DHxxxxxx` trong transaction, hàm sinh mật khẩu ngẫu nhiên `random_int()`.
  - `final-api/web/import_template.csv`: File CSV mẫu UTF-8 gồm dòng tiêu đề (`code,name,type,email,phone,facebook,note`) và 2 dòng dữ liệu ví dụ hợp lệ.
  - `frontend/src/components/common/{StepBar.jsx, ConfirmDialog.jsx, Pagination.jsx, ImageModal.jsx}`.
- **Thành viên 3:**
  - `final-api/sql/schema.sql`: Tạo đủ 5 bảng (`admins`, `users`, `customers`, `customer_activities`, `orders`), khóa ngoại, khóa `UNIQUE (user_id, code/email/phone/order_code)` cho mô hình SaaS (đảm bảo `customers.email` và `customers.phone` cho phép `NULL`).
  - `final-api/sql/seed.sql`: Dữ liệu mẫu gồm 1 admin, 3–4 user (đủ trạng thái hoạt động, chưa kích hoạt, bị khóa, yêu cầu reset), khách hàng, lịch sử chăm sóc và đơn hàng trải dài nhiều tháng để phục vụ kiểm thử và vẽ biểu đồ.
  - `frontend/src/main.jsx`, `frontend/src/App.jsx` (khai báo toàn bộ route), `frontend/src/index.css` (bộ màu & nhãn từ HTML mẫu), `frontend/src/components/layout/MainLayout.jsx`, `frontend/src/utils/{format.js, constants.js}`.

---

## 3. Chi tiết đầu việc từng thành viên

### 3.1. Nhóm trưởng (`feature/core-auth-report` — 25 file)

**Backend (`final-api/` — 14 file):**
1. `app/common/{db.php, auth.php, mail.php, response.php}` (4 file nền).
2. `api/auth/login.php`: Validate tối thiểu 4 / 6 ký tự; **luôn tìm bảng `users` trước, `admins` sau**; kiểm tra `users.status` (`0` chưa kích hoạt, `2` bị khóa); gọi `session_regenerate_id(true)`; cập nhật `users.last_login`; trả thông báo chung khi sai (không làm lộ tài khoản thuộc bảng nào).
3. `api/auth/logout.php` & `api/auth/me.php`: Hủy đúng `$_SESSION['user']` hoặc `$_SESSION['admin']`; `me.php` truy vấn lại `users.status` từ DB mỗi lần F5, khác `1` thì hủy session ngay.
4. `api/auth/forgot_password.php`: Bật `reset_requested = 1`, `reset_requested_at = NOW()` cho user `status = 1`; không tự gửi mail; trả cùng một thông báo dù email có tồn tại hay không; chặn spam quá **5 lần / 10 phút** trong session.
5. `api/user/register.php` & `api/user/activate.php`: Đăng ký 3 bước (`validate` / `commit`); cho phép ghi đè nếu email cũ `status = 0` đã quá 24 giờ; upload avatar kiểm tra phần mở rộng + **MIME thật**, ≤ 2MB, đổi tên `uniqid()`; sinh `activation_token` + `token_expired` (+24h); gửi email kích hoạt (lỗi gửi mail thì xóa bản ghi vừa thêm). `activate.php` kích hoạt `status = 1`, xóa token dùng 1 lần.
6. `batch/delete_inactive_users.php`: Chặn gọi qua trình duyệt (`php_sapi_name() !== 'cli'`); xóa user `status = 0` tạo quá 1 ngày trong transaction; xóa file avatar tương ứng; ghi log vào `batch/log/delete_inactive_users.log`.
7. `api/customers/import_preview.php` & `api/customers/import_confirm.php`: Đọc CSV UTF-8 (bỏ BOM nếu có), ≤ 2MB, ≤ 1000 dòng, khớp đúng tiêu đề tệp mẫu; validate từng dòng theo rule No7 + kiểm tra trùng DB **và trùng giữa các dòng trong cùng tệp**; lưu kết quả tạm vào `$_SESSION['import_preview']`; bước confirm ghi tất cả dòng hợp lệ (thêm mới / cập nhật) trong **1 transaction duy nhất** (lỗi bất kỳ thì `rollBack()` toàn bộ).
8. `api/report/index.php`: Validate bộ lọc `from` / `to` (`Y-m`, `from <= to`, không vượt tháng hiện tại, tối đa 24 tháng; mặc định 12 tháng gần nhất); trả đủ **7 chỉ số KPI** kèm % thay đổi so với kỳ trước cùng độ dài; điền sẵn đủ các tháng (`0` nếu không có dữ liệu) cho 6 chuỗi số liệu (`new_customers`, `converted`, `total_customers` lũy kế, `revenue`, `paid`, `orders`) và Top 5 khách hàng.

**Frontend (`frontend/src/` — 11 file):**
- `api/{axiosClient.js, authApi.js, reportApi.js}`
- `context/AuthContext.jsx`, `components/layout/ProtectedRoute.jsx`
- `pages/auth/{LoginPage.jsx, ForgotPasswordPage.jsx, RegisterPage.jsx, ActivatePage.jsx}` (Register 3 bước; Activate hiển thị 3 trạng thái: thành công / không hợp lệ / hết hạn)
- `pages/customers/CustomerImportPage.jsx`: Luồng 3 bước (Chọn tệp → Kết quả kiểm tra kèm lọc *Chỉ hiện dòng lỗi* → Hoàn tất)
- `pages/report/ReportPage.jsx`: Bộ lọc tháng, 7 thẻ KPI (mũi tên `▲` xanh / `▼` đỏ), 4 biểu đồ **Chart.js 4** đúng màu `#2B8ADB` & `#C25E1C` (đơn vị triệu đồng cho biểu đồ tiền, xử lý khi kỳ chưa có dữ liệu) và bảng Top 5 khách hàng

---

### 3.2. Thành viên 2 (`feature/customers-admin` — 22 file)

**Backend (`final-api/` — 10 file):**
1. `app/common/helpers.php` & `web/import_template.csv` (2 file nền).
2. `api/customers/index.php`: Lọc theo `user_id = :uid` (lấy từ session), từ khóa (`code`, `name`, `email`, `phone`), phân loại (chọn nhiều), ngày tạo từ/đến, checkbox *Cần chăm sóc* (`next_contact_at <= cuối ngày hôm nay`); `LEFT JOIN orders` tính `order_count` & `revenue` (bỏ đơn Đã hủy); phân trang 10/20 dòng; sắp theo `id DESC`.
3. `api/customers/save.php`: Dùng chung cho Thêm (No7) & Sửa (No8) theo 2 pha (`validate` / `commit`); chuẩn hóa SĐT (10–11 chữ số bắt đầu bằng `0`); validate link Facebook; bắt buộc có **ít nhất 1 trong Email / SĐT / Facebook**; check trùng trong phạm vi `user_id`; tự sinh mã `KHxxxxx` trong transaction khi bỏ trống; gán `converted_at` khi là Khách hàng.
4. `api/customers/delete.php`: Chặn xóa nếu khách hàng đã có đơn hàng (kể cả đơn Đã hủy); xóa khách hàng + `customer_activities` trong cùng transaction (luôn kèm `AND user_id = :uid`).
5. `api/customers/detail.php` & `api/customers/activity.php`: Trả thông tin KH + 6 thẻ số liệu + toàn bộ lịch sử chăm sóc + bảng đơn hàng của KH; `POST activity.php` validate thời gian không ở tương lai & hẹn tiếp phải sau thời gian chăm sóc, cập nhật `customers.next_contact_at` nếu là lần mới nhất; `DELETE activity.php` xóa bản ghi và tự tính lại `next_contact_at` theo lần mới nhất còn lại.
6. `api/customers/export_csv.php`: Xuất toàn bộ kết quả theo bộ lọc hiện tại bằng `fputcsv()` kèm **UTF-8 BOM** (`\xEF\xBB\xBF`), tên file `customers_YYYYmmdd_His.csv`, chống CSV injection cho dữ liệu tự do.
7. `api/admin/users.php` & `api/admin/user_action.php` (No2 Admin): Tìm kiếm/lọc user theo trạng thái, từ khóa, *Yêu cầu reset* (`reset_requested = 1`), phân trang 10/20; Khóa (`status = 2`) / Mở khóa (`status = 1`); Xóa user + file avatar (**chặn nếu user đã có khách hàng**); Reset mật khẩu sinh 10 ký tự bằng `random_int()`, cập nhật trong transaction kèm `reset_requested = 1` và gửi mail qua `app/common/mail.php` (lỗi gửi mail thì `rollBack()`).

**Frontend (`frontend/src/` — 12 file):**
- `components/common/{StepBar.jsx, ConfirmDialog.jsx, Pagination.jsx, ImageModal.jsx}`
- `api/{customerApi.js, adminApi.js}`
- `pages/customers/CustomerListPage.jsx`: Bộ lọc (đọc sẵn query `?need_contact=1` từ trang chủ), bảng danh sách, nút Export CSV, xác nhận Xóa
- `pages/customers/CustomerFormPage.jsx`: Dùng chung cho `/customers/new` (No7) & `/customers/:id/edit` (No8) với luồng 3 bước
- `pages/customers/CustomerDetailPage.jsx` & `ActivityModal.jsx`: 6 thẻ số liệu, nút *Sửa*, nút *Tạo đơn hàng* (chuyển `/orders/new?customer_id=:id`), popup *Thêm chăm sóc* cập nhật UI ngay không tải lại trang, xóa chăm sóc và bảng đơn hàng
- `pages/admin/{AdminHomePage.jsx, UserListPage.jsx}`: Trang chủ Admin + bảng quản lý user tích hợp `ImageModal` xem ảnh đại diện gốc và `ConfirmDialog`

---

### 3.3. Thành viên 3 (`feature/orders-profile` — 20 file)

**Backend (`final-api/` — 8 file):**
1. `sql/{schema.sql, seed.sql}` (2 file DB nền).
2. `api/orders/index.php`: `JOIN customers` với `orders.user_id = :uid`; lọc theo khách hàng (`code`/`name`), tên sản phẩm, trạng thái thanh toán (chọn nhiều), ngày đặt từ/đến; phân trang 10/20; sắp theo `order_date DESC, id DESC`; trả kèm **dòng tổng trên toàn bộ kết quả lọc** (Tổng thành tiền bỏ đơn Đã hủy, Đã thu, Còn phải thu).
3. `api/orders/save.php`: Dùng chung cho Thêm (No12) & Sửa (No13) theo 2 pha (`validate` / `commit`); kiểm tra `customer_id` thuộc user đang đăng nhập; validate ngày đặt ≤ hôm nay, số lượng `1..100000`, đơn giá `0..1.000.000.000`, thành tiền ≤ `999.999.999.999`; **server tự tính `total_amount = quantity × unit_price`** và `paid_amount` theo 4 trạng thái (`1, 4 → 0`; `3 → total_amount`; `2 → 0 < paid < total`); sinh mã `DHxxxxxx` trong transaction; **nếu KH đang là Lead (`1`) và đơn khác Đã hủy (`4`) → cập nhật `customer_type = 2, converted_at = NOW()`**.
4. `api/orders/delete.php`: Xóa đơn hàng kèm `AND user_id = :uid`; không đổi khách hàng về Lead.
5. `api/dashboard/reminders.php`: Theo múi giờ `Asia/Ho_Chi_Minh`, trả dòng tóm tắt + tối đa **10 khách hàng** có `next_contact_at <= cuối ngày hôm nay` (kèm hình thức lần chăm sóc gần nhất) + tối đa **10 đơn hàng** `payment_status IN (1, 2)` sắp `order_date ASC`.
6. `api/user/profile.php` & `api/user/change_password.php` (No5 Hồ sơ): Xem & cập nhật tên hiển thị + avatar (kiểm tra đuôi & MIME thật ≤ 2MB, xóa ảnh cũ, cập nhật lại `$_SESSION['user']`); đổi mật khẩu kiểm tra mật khẩu hiện tại, ràng buộc 8–32 ký tự có chữ và số, `session_regenerate_id(true)`.

**Frontend (`frontend/src/` — 12 file):**
- `main.jsx`, `App.jsx`, `index.css`, `components/layout/MainLayout.jsx`, `utils/{format.js, constants.js}`
- `api/{orderApi.js, userApi.js}` (nhóm trưởng bổ sung `register`, `activate` vào `userApi.js` nếu cần, hoặc chốt hàm sẵn từ Ngày 1)
- `pages/user/UserHomePage.jsx`: Menu điều hướng User + 2 khối **Nhắc việc hôm nay** + link *Xem tất cả* dẫn sang `/customers?need_contact=1` và `/orders?payment_status=1,2`
- `pages/user/ProfilePage.jsx`: Form cập nhật thông tin tài khoản (email chỉ đọc, tên hiển thị, avatar) & khối Đổi mật khẩu
- `pages/orders/OrderListPage.jsx`: Bộ lọc (đọc sẵn query `?payment_status=1,2` từ trang chủ), dòng tổng kết quả, bảng đơn hàng và hộp thoại xác nhận Xóa
- `pages/orders/OrderFormPage.jsx`: Dùng chung cho `/orders/new` (No12, tự chọn sẵn khách hàng nếu có `?customer_id=...`) & `/orders/:id/edit` (No13); tự tính Thành tiền realtime, ẩn/hiện ô *Số tiền đã thanh toán* theo trạng thái, luồng 3 bước

---

## 4. Quy ước giao tiếp & Kiểm thử chéo trước khi nộp

1. **Chuẩn JSON phản hồi dùng chung:**
   - Thành công: `{ "success": true, "message": "...", "data": ... }`
   - Lỗi validate / nghiệp vụ: `{ "success": false, "message": "...", "errors": { "field": "Nội dung lỗi" } }`
2. **Điểm giao nối giữa các phân hệ:**
   - `frontend/src/api/customerApi.js`: Thành viên 2 viết các hàm CRUD & Export CSV; Nhóm trưởng thêm 2 hàm `importPreview` & `importConfirm`.
   - `frontend/src/api/userApi.js`: Thành viên 3 viết `getProfile`, `updateProfile`, `changePassword`; Nhóm trưởng dùng/bổ sung `register`, `activate`.
   - `CustomerDetailPage.jsx` (Thành viên 2) → chuyển sang `/orders/new?customer_id=:id` (Thành viên 3).
   - `UserHomePage.jsx` (Thành viên 3) → chuyển sang `/customers?need_contact=1` (Thành viên 2) và `/orders?payment_status=1,2` (Thành viên 3).
3. **Checklist kiểm thử tích hợp:**
   - **Chống IDOR (SaaS):** Thay đổi `id` khách hàng / đơn hàng / chăm sóc sang bản ghi của user khác → API phải trả lỗi không tìm thấy (`404` / `400`).
   - **Phân quyền Admin / User:** Dùng session Admin gọi API User hoặc ngược lại → bắt buộc trả `403`.
   - **Khóa tài khoản realtime:** Admin khóa tài khoản User đang đăng nhập → request kế tiếp của User đó phải hủy session và chuyển về `/login`.
   - **Kiểm tra dữ liệu & giao dịch (Transaction):** Thử Import CSV có dòng lỗi/trùng, thử tạo đơn hàng làm Lead chuyển thành Khách hàng, thử chạy CLI `php final-api/batch/delete_inactive_users.php`.
