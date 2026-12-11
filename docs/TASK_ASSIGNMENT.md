# Phân công công việc nhóm — Dự án CRM No3 (SaaS)

Tài liệu phân chia công việc cho 3 thành viên phát triển song song trên monorepo `team_18_no_3` (`final-api/` + `frontend/`), bám sát đặc tả kỹ thuật tại [No3_quan_ly_khach_hang_crm.md](No3_quan_ly_khach_hang_crm.md) và bản mẫu giao diện [No3_quan_ly_khach_hang_crm.html](No3_quan_ly_khach_hang_crm.html).

---

## 1. Tổng quan phân công & nhánh Git

| Thành viên | Nhánh Git | Phạm vi đảm nhiệm |
|---|---|---|
| **Nhóm trưởng** | `feature/core-auth-report` | Hạ tầng cốt lõi & bảo mật SaaS, Hệ thống Auth / Phân quyền / Admin / User / Batch (No1–No5, BATCH), Import CSV 3 bước (No10), Báo cáo & Biểu đồ Chart.js (No14) |
| **Thành viên 2** | `feature/customers` | Quản lý Khách hàng & Tìm kiếm (No6), Thêm/Sửa khách hàng 3 bước (No7, No8), Chi tiết khách hàng & Lịch sử chăm sóc popup (No9), Export CSV, UI Components dùng chung |
| **Thành viên 3** | `feature/orders-dashboard` | Quản lý Đơn hàng & Tìm kiếm (No11), Thêm/Sửa đơn hàng 3 bước & tự chuyển Lead → Khách hàng (No12, No13), Nhắc việc Trang chủ User, Dữ liệu mẫu & Giao diện CSS chung |

---

## 2. Công việc chốt khung Ngày 1 (Merge vào `main` trước khi tách nhánh)

Mỗi thành viên hoàn thiện phần nền theo đúng danh sách file dưới đây để tránh xung đột Git về sau:

- **Nhóm trưởng:**
  - `final-api/sql/schema.sql`: Tạo đủ 5 bảng (`admins`, `users`, `customers`, `customer_activities`, `orders`), khóa ngoại, khóa `UNIQUE (user_id, code/email/phone/order_code)` cho mô hình SaaS (đảm bảo `customers.email` và `customers.phone` cho phép `NULL`).
  - `final-api/app/common/{db.php, auth.php, mail.php, response.php, helpers.php}`: Kết nối PDO, middleware kiểm tra `$_SESSION['admin']` / `$_SESSION['user']` + đọc lại `users.status`, cấu hình PHPMailer, chuẩn JSON response, hàm sinh mã `KH`/`DH` trong transaction, chuẩn hóa SĐT và chống CSV injection.
  - `frontend/src/App.jsx`, `frontend/src/api/axiosClient.js`, `frontend/src/context/AuthContext.jsx`, `frontend/src/components/layout/{MainLayout.jsx, ProtectedRoute.jsx}`.
- **Thành viên 2:**
  - `final-api/web/import_template.csv`: File CSV mẫu UTF-8 gồm dòng tiêu đề (`code,name,type,email,phone,facebook,note`) và 2 dòng dữ liệu ví dụ hợp lệ.
  - `frontend/src/components/common/{StepBar.jsx, ConfirmDialog.jsx, Pagination.jsx, ImageModal.jsx}`: Các component dùng chung cho toàn bộ form 3 bước, hộp thoại xác nhận, phân trang 10/20 dòng và lightbox xem ảnh gốc.
- **Thành viên 3:**
  - `final-api/sql/seed.sql`: Dữ liệu mẫu gồm 1 admin, 3–4 user (đủ trạng thái hoạt động, chưa kích hoạt, bị khóa, yêu cầu reset), khách hàng, lịch sử chăm sóc và đơn hàng trải dài nhiều tháng để phục vụ kiểm thử và vẽ biểu đồ.
  - `frontend/src/index.css`: Hệ thống màu sắc, layout, bảng, nút, nhãn trạng thái (`Lead`, `Khách hàng`, `Quá hạn`, `Chưa thanh toán`, `Thanh toán một phần`, `Đã thanh toán`, `Đã hủy`) bám sát bản mẫu HTML.
  - `frontend/src/utils/{format.js, constants.js}`: Hàm format tiền VNĐ, định dạng ngày giờ `Y-m-d H:i`, tính số ngày quá hạn, bảng map nhãn & màu trạng thái.

---

## 3. Chi tiết đầu việc từng thành viên

### 3.1. Nhóm trưởng (`feature/core-auth-report`)

#### A. Backend (`final-api/`)
1. **Xác thực & Phiên đăng nhập (`api/auth/`):**
   - `login.php`: Validate độ dài tối thiểu (4 / 6 ký tự); luôn truy vấn bảng `users` trước, `admins` sau; kiểm tra `users.status` (`0`: chưa kích hoạt, `2`: bị khóa); gọi `session_regenerate_id(true)`; cập nhật `users.last_login`; trả thông báo chung khi sai thông tin (không làm lộ tài khoản thuộc bảng nào).
   - `logout.php` & `me.php`: Hủy đúng `$_SESSION['user']` hoặc `$_SESSION['admin']`; `me.php` truy vấn lại `users.status` mỗi lần kiểm tra phiên, nếu khác `1` thì hủy session ngay.
   - `forgot_password.php`: Bật `reset_requested = 1`, `reset_requested_at = NOW()` cho user `status = 1`; luôn trả cùng một thông báo chung; giới hạn tối đa **5 lần gửi / 10 phút** trong session để chống spam.
2. **Quản trị User & Batch (`api/admin/`, `batch/`):**
   - `users.php`: Tìm kiếm/lọc theo trạng thái, từ khóa (`email`, `name`), checkbox *Yêu cầu reset* (`reset_requested = 1`), phân trang 10/20 dòng.
   - `user_action.php`: Khóa (`status = 2`), Mở khóa (`status = 1`), Xóa user + tệp avatar (chặn nếu user đã có khách hàng), và Reset mật khẩu: sinh mật khẩu 10 ký tự bằng `random_int()`, cập nhật trong transaction kèm điều kiện `reset_requested = 1`, gửi email qua `app/common/mail.php` (gửi thất bại thì `rollBack()` và ghi `error_log()`).
   - `batch/delete_inactive_users.php`: Chặn gọi qua trình duyệt (`php_sapi_name() !== 'cli'`); xóa user `status = 0` tạo quá 24 giờ trong transaction; xóa file avatar tương ứng; ghi log vào `batch/log/delete_inactive_users.log`.
3. **Tài khoản User (`api/user/`):**
   - `register.php`: Validate theo 2 pha (`validate` / `commit`); cho phép ghi đè nếu email cũ `status = 0` đã quá 24 giờ; kiểm tra đuôi file + **MIME thật** của avatar (jpg/jpeg/png/gif, ≤ 2MB), đổi tên bằng `uniqid()`; sinh `activation_token` + `token_expired` (+24h); gửi email kích hoạt (lỗi gửi mail thì xóa bản ghi vừa thêm).
   - `activate.php`: Kiểm tra token hợp lệ, chưa hết hạn; cập nhật `status = 1`, xóa `activation_token` (dùng 1 lần).
   - `profile.php` & `change_password.php`: Xem/cập nhật tên hiển thị và avatar (xóa ảnh cũ khi thay mới), đồng bộ lại session; đổi mật khẩu kiểm tra mật khẩu cũ, ràng buộc 8–32 ký tự có chữ và số, gọi `session_regenerate_id(true)`.
4. **Import CSV 3 bước (`api/customers/`):**
   - `import_preview.php`: Đọc CSV UTF-8 (xử lý bỏ BOM nếu có), kiểm tra dung lượng ≤ 2MB, ≤ 1000 dòng, khớp đúng dòng tiêu đề tệp mẫu; validate từng dòng theo rule của No7; kiểm tra trùng mã/email/SĐT với DB của user **và trùng giữa các dòng trong cùng tệp**; lưu kết quả vào `$_SESSION['import_preview']`.
   - `import_confirm.php`: Đọc `$_SESSION['import_preview']`, thực hiện `INSERT` / `UPDATE` (tùy lựa chọn khi trùng) trong **1 transaction duy nhất** (lỗi bất kỳ thì `rollBack()` toàn bộ); xóa session preview sau khi hoàn tất.
5. **Báo cáo tổng hợp (`api/report/index.php`):**
   - Validate bộ lọc `from` / `to` (định dạng `Y-m`, `from <= to`, không vượt tháng hiện tại, tối đa 24 tháng; mặc định 12 tháng gần nhất).
   - Trả đủ 7 chỉ số KPI kèm % thay đổi so với kỳ trước cùng độ dài; tạo sẵn mảng đủ các tháng trong kỳ (tháng không có dữ liệu gán `0`) cho 6 chuỗi dữ liệu (`new_customers`, `converted`, `total_customers` lũy kế, `revenue`, `paid`, `orders`); trả danh sách Top 5 khách hàng doanh thu cao nhất trong kỳ.

#### B. Frontend (`frontend/src/`)
- `api/{authApi.js, adminApi.js, userApi.js, reportApi.js}` và bổ sung `importPreview`, `importConfirm` trong `customerApi.js`.
- `pages/auth/`: `LoginPage.jsx`, `ForgotPasswordPage.jsx`, `RegisterPage.jsx` (3 bước), `ActivatePage.jsx`.
- `pages/admin/`: `AdminHomePage.jsx`, `UserListPage.jsx` (tích hợp `ImageModal` và `ConfirmDialog`).
- `pages/user/`: `ProfilePage.jsx` và dựng khung điều hướng ban đầu cho `UserHomePage.jsx`.
- `pages/customers/CustomerImportPage.jsx`: Luồng 3 bước (Chọn tệp → Kết quả kiểm tra kèm lọc *Chỉ hiện dòng lỗi* → Hoàn tất).
- `pages/report/ReportPage.jsx`: Bộ lọc tháng, 7 thẻ KPI (hiển thị mũi tên `▲` xanh / `▼` đỏ), 4 biểu đồ **Chart.js 4** đúng màu `#2B8ADB` & `#C25E1C` (đơn vị triệu đồng cho biểu đồ tiền, xử lý trạng thái chưa có dữ liệu) và bảng Top 5 khách hàng.

---

### 3.2. Thành viên 2 (`feature/customers`)

#### A. Backend (`final-api/`)
1. **Tìm kiếm & Danh sách khách hàng (`api/customers/index.php`):**
   - Lọc theo `user_id = :uid` (lấy từ session), từ khóa (`code`, `name`, `email`, `phone`), phân loại (chọn nhiều), khoảng ngày tạo (`created`), checkbox *Cần chăm sóc* (`next_contact_at <= cuối ngày hôm nay`).
   - `LEFT JOIN orders` để đếm `order_count` và tính `revenue` (loại trừ đơn `payment_status = 4`); phân trang 10/20 dòng; sắp xếp `id DESC`.
2. **Thêm mới & Sửa khách hàng (`api/customers/save.php`):**
   - Dùng chung cho No7 & No8 theo 2 pha (`validate` / `commit`).
   - Chuẩn hóa SĐT (loại bỏ khoảng trắng, dấu chấm, dấu gạch ngang; kiểm tra 10–11 chữ số bắt đầu bằng `0`); kiểm tra link Facebook hợp lệ; bắt buộc có **ít nhất 1 trong Email / SĐT / Facebook**; kiểm tra trùng `code`, `email`, `phone` trong phạm vi `user_id`.
   - Khi thêm mới để trống mã: tự sinh `KH` + 5 chữ số trong transaction; tự cập nhật `converted_at` khi lưu với phân loại Khách hàng.
3. **Xóa khách hàng (`api/customers/delete.php`):**
   - Chặn xóa nếu khách hàng đã phát sinh đơn hàng (kể cả đơn Đã hủy).
   - Xóa bản ghi `customers` và các `customer_activities` liên quan trong cùng transaction (luôn kèm `AND user_id = :uid`).
4. **Chi tiết & Lịch sử chăm sóc (`api/customers/detail.php`, `activity.php`):**
   - `detail.php`: Trả thông tin khách hàng, 6 thẻ số liệu (Số đơn, Doanh thu, Đã thu, Còn phải thu, Lần chăm sóc gần nhất, Hẹn tiếp theo), toàn bộ lịch sử chăm sóc (`activity_at DESC`) và bảng đơn hàng của khách (`order_date DESC`).
   - `activity.php` (`POST`): Validate thời gian không ở tương lai, ngày hẹn tiếp theo (nếu có) phải sau thời gian chăm sóc; thêm vào `customer_activities` và cập nhật `customers.next_contact_at` trong transaction nếu là lần chăm sóc mới nhất.
   - `activity.php` (`DELETE`): Xóa bản ghi lịch sử kèm `user_id = :uid`; nếu xóa lần mới nhất thì tự động tính lại `customers.next_contact_at` theo lần mới nhất còn lại.
5. **Xuất CSV (`api/customers/export_csv.php`):**
   - Áp dụng cùng bộ lọc tìm kiếm (xuất toàn bộ kết quả lọc, không giới hạn trang hiện tại); ghi bằng `fputcsv()` với **UTF-8 BOM** (`\xEF\xBB\xBF`), tên file `customers_YYYYmmdd_His.csv`; chống CSV injection cho các ô dữ liệu tự do.

#### B. Frontend (`frontend/src/`)
- `api/customerApi.js` (các hàm CRUD khách hàng, chăm sóc, link Export CSV).
- `pages/customers/CustomerListPage.jsx`: Bộ lọc tìm kiếm (đọc sẵn query `?need_contact=1` khi chuyển từ trang chủ), bảng danh sách, nút Export CSV, xác nhận Xóa qua `ConfirmDialog`.
- `pages/customers/CustomerFormPage.jsx`: Dùng chung cho `/customers/new` (No7) và `/customers/:id/edit` (No8) với luồng 3 bước (`StepBar`).
- `pages/customers/CustomerDetailPage.jsx` & `ActivityModal.jsx`: Hiển thị 6 thẻ số liệu, nút *Sửa*, nút *Tạo đơn hàng* (điều hướng `/orders/new?customer_id=:id`), popup *Thêm chăm sóc* cập nhật UI ngay không tải lại trang, xóa lịch sử chăm sóc và bảng đơn hàng của khách.

---

### 3.3. Thành viên 3 (`feature/orders-dashboard`)

#### A. Backend (`final-api/`)
1. **Tìm kiếm & Danh sách đơn hàng (`api/orders/index.php`):**
   - `JOIN customers` với `orders.user_id = :uid`; lọc theo khách hàng (`customers.code` / `customers.name`), tên sản phẩm, trạng thái thanh toán (chọn nhiều), ngày đặt từ/đến.
   - Sắp xếp `order_date DESC, id DESC`; phân trang 10/20 dòng.
   - Tính và trả về **dòng tổng trên toàn bộ kết quả lọc**: Tổng thành tiền (không tính đơn Đã hủy), Đã thu, Còn phải thu.
2. **Thêm mới & Sửa đơn hàng (`api/orders/save.php`):**
   - Dùng chung cho No12 & No13 theo 2 pha (`validate` / `commit`).
   - Xác thực `customer_id` thuộc user đang đăng nhập; validate ngày đặt ≤ hôm nay, số lượng `1..100000`, đơn giá `0..1.000.000.000`, thành tiền ≤ `999.999.999.999`.
   - **Server tự tính `total_amount = quantity × unit_price`** và chuẩn hóa `paid_amount` theo 4 trạng thái thanh toán (`1, 4 → 0`; `3 → total_amount`; `2 → 0 < paid < total`).
   - Khi thêm mới: tự sinh mã `DH` + 6 chữ số trong transaction.
   - **Tự động chuyển đổi Lead:** Trong cùng transaction, nếu khách hàng đang là Lead (`1`) và đơn hàng có trạng thái khác Đã hủy (`4`), cập nhật `customers.customer_type = 2, converted_at = NOW()`.
3. **Xóa đơn hàng (`api/orders/delete.php`):**
   - Xóa đơn hàng kèm `AND user_id = :uid`; giữ nguyên `customers.customer_type` (không chuyển ngược về Lead).
4. **Nhắc việc Trang chủ User (`api/dashboard/reminders.php`):**
   - Lấy mốc ngày hôm nay theo múi giờ `Asia/Ho_Chi_Minh`.
   - Trả tóm tắt số khách hàng cần chăm sóc (kèm số quá hạn), tổng số đơn & tổng tiền còn phải thu.
   - Trả tối đa **10 khách hàng** có `next_contact_at <= cuối ngày hôm nay` (sắp tăng dần, kèm hình thức lần chăm sóc gần nhất) và tối đa **10 đơn hàng** có `payment_status IN (1, 2)` (sắp `order_date ASC` — đơn cũ nhất lên đầu).

#### B. Frontend (`frontend/src/`)
- `api/{orderApi.js, reportApi.js}`.
- `pages/user/UserHomePage.jsx`: Ghép phần **Nhắc việc hôm nay** (tóm tắt + 2 bảng tối đa 10 dòng + 2 link *Xem tất cả* dẫn sang `/customers?need_contact=1` và `/orders?payment_status=1,2`) vào dưới phần menu trang chủ User.
- `pages/orders/OrderListPage.jsx`: Bộ lọc tìm kiếm (nhận sẵn query `?payment_status=1,2` từ trang chủ), dòng tổng kết quả, bảng đơn hàng và hộp thoại xác nhận Xóa.
- `pages/orders/OrderFormPage.jsx`: Dùng chung cho `/orders/new` (No12, tự chọn sẵn khách hàng nếu có `?customer_id=...` trên URL) và `/orders/:id/edit` (No13); tự tính Thành tiền realtime khi nhập, chỉ hiện và bắt buộc ô *Số tiền đã thanh toán* khi trạng thái = *Thanh toán một phần*, luồng 3 bước (`StepBar`).

---

## 4. Quy ước giao tiếp & Kiểm thử chéo trước khi nộp

1. **Chuẩn JSON phản hồi dùng chung:**
   - Thành công: `{ "success": true, "message": "...", "data": ... }`
   - Lỗi validate / nghiệp vụ: `{ "success": false, "message": "...", "errors": { "field": "Nội dung lỗi" } }`
2. **Điểm giao nối giữa các phân hệ:**
   - `frontend/src/pages/customers/CustomerDetailPage.jsx` (Thành viên 2) → chuyển sang `/orders/new?customer_id=:id` (Thành viên 3).
   - `frontend/src/pages/user/UserHomePage.jsx` (Nhóm trưởng dựng menu, Thành viên 3 ghép khối Nhắc việc) → chuyển sang `/customers?need_contact=1` (Thành viên 2) và `/orders?payment_status=1,2` (Thành viên 3).
   - `frontend/src/api/customerApi.js` → Nhóm trưởng bổ sung hàm gọi Import CSV, Thành viên 2 đảm nhiệm phần CRUD & Export CSV.
3. **Checklist kiểm thử tích hợp:**
   - **Chống IDOR (SaaS):** Thay đổi `id` khách hàng / đơn hàng / chăm sóc sang bản ghi của user khác → API phải trả lỗi không tìm thấy (`404` / `400`).
   - **Phân quyền Admin / User:** Dùng session Admin gọi API User hoặc ngược lại → bắt buộc trả `403`.
   - **Khóa tài khoản realtime:** Admin khóa tài khoản User đang đăng nhập → request kế tiếp của User đó phải hủy session và chuyển về `/login`.
   - **Kiểm tra dữ liệu & giao dịch (Transaction):** Thử Import CSV có dòng lỗi/trùng, thử tạo đơn hàng làm Lead chuyển thành Khách hàng, thử chạy CLI `php final-api/batch/delete_inactive_users.php`.
