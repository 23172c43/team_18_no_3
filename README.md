Gom chung cả React và PHP vào **1 kho Git (monorepo)** gồm 2 thư mục gốc `final-api/` (Backend PHP — giữ đúng tên thư mục trong đặc tả để khớp đường dẫn cron và upload) và `frontend/` (React + Vite), chia nhỏ theo 3 luồng để cả nhóm code song song không đụng file nhau.

---

## 1. Cấu trúc tổng thể

```text
crm-no3/
├── .gitignore                      # Bỏ qua node_modules, vendor, .env, ảnh upload, file log
├── README.md                       # Hướng dẫn cài DB, chạy PHP & Vite cho cả nhóm
├── final-api/                      # Backend PHP + SQL + Batch (trỏ vào htdocs/final-api hoặc /var/www/final-api)
└── frontend/                       # Frontend React (Vite)

```

---

## 2. Thư mục Backend (`final-api/`)

```text
final-api/
├── composer.json                   # Cài phpmailer/phpmailer để gửi email kích hoạt & reset MK
├── .env.example                    # Mẫu cấu hình DB, SMTP và URL frontend (copy thành .env ở máy cá nhân)
├── sql/
│   ├── schema.sql                  # Tạo 5 bảng: admins, users, customers, customer_activities, orders
│   └── seed.sql                    # Dữ liệu mẫu (1 admin, 2-3 user, vài khách hàng & đơn hàng)
│
├── app/
│   └── common/
│       ├── db.php                  # Kết nối PDO (đặc tả yêu cầu đúng đường dẫn này)
│       ├── mail.php                # Hàm gửi email chung (đặc tả yêu cầu đúng đường dẫn này)
│       ├── auth.php                # Kiểm tra $_SESSION['admin'] / $_SESSION['user'] và đọc lại users.status
│       ├── response.php            # Hàm jsonSuccess(), jsonError(code, errors) dùng chung
│       └── helpers.php             # Chuẩn hóa SĐT, chống CSV injection, sinh mã KH/DH trong transaction
│
├── api/
│   ├── auth/                       # [Người 1]
│   │   ├── login.php               # POST: tìm bảng users trước, admins sau; trả về role
│   │   ├── logout.php              # POST: hủy $_SESSION['user'] hoặc $_SESSION['admin']
│   │   ├── me.php                  # GET: check phiên đăng nhập khi F5 & verify users.status = 1
│   │   └── forgot_password.php     # POST: bật reset_requested = 1 (chặn spam 5 lần / 10 phút)
│   │
│   ├── admin/                      # [Người 1]
│   │   ├── users.php               # GET: tìm kiếm, lọc trạng thái / yêu cầu reset, phân trang
│   │   └── user_action.php         # POST: khóa, mở khóa, xóa (chặn nếu có KH), reset MK + gửi mail
│   │
│   ├── user/                       # [Người 1]
│   │   ├── register.php            # POST (multipart): validate/commit đăng ký + upload avatar + gửi mail
│   │   ├── activate.php            # POST: nhận token, đổi status = 1, xóa token (hạn 24h)
│   │   ├── profile.php             # GET/POST: xem & cập nhật tên hiển thị, avatar
│   │   └── change_password.php     # POST: đổi mật khẩu + session_regenerate_id(true)
│   │
│   ├── customers/                  # [Người 2]
│   │   ├── index.php               # GET: tìm kiếm KH + LEFT JOIN orders đếm đơn, tính doanh thu
│   │   ├── detail.php              # GET: thông tin KH + 6 thẻ số liệu + lịch sử chăm sóc + đơn hàng
│   │   ├── save.php                # POST: validate/commit thêm mới (No7) & sửa (No8)
│   │   ├── delete.php              # POST: xóa KH + customer_activities (chặn nếu đã có đơn)
│   │   ├── activity.php            # POST/DELETE: thêm & xóa chăm sóc, cập nhật customers.next_contact_at
│   │   ├── import_preview.php      # POST: đọc CSV, kiểm tra lỗi/trùng, lưu $_SESSION['import_preview']
│   │   ├── import_confirm.php      # POST: đọc session và ghi DB trong 1 transaction
│   │   └── export_csv.php          # GET: xuất file CSV có UTF-8 BOM & chống CSV injection
│   │
│   ├── orders/                     # [Người 3]
│   │   ├── index.php               # GET: tìm kiếm đơn + dòng tổng (thành tiền, đã thu, còn nợ)
│   │   ├── save.php                # POST: validate/commit thêm (No12) & sửa (No13), tự tính tiền & chuyển Lead
│   │   └── delete.php              # POST: xóa đơn hàng (không đổi khách hàng về Lead)
│   │
│   ├── dashboard/                  # [Người 3]
│   │   └── reminders.php           # GET: 10 KH đến/quá hạn chăm sóc + 10 đơn hàng còn nợ (Home User)
│   │
│   └── report/                     # [Người 3]
│       └── index.php               # GET: trả JSON 7 chỉ số KPI, Top 5 KH và mảng số liệu theo tháng
│
├── web/
│   ├── avatar/                     # Lưu ảnh đại diện user (để file .gitkeep)
│   └── import_template.csv         # File mẫu Import CSV (tiêu đề + 2 dòng ví dụ)
│
└── batch/                          # [Người 1]
    ├── delete_inactive_users.php   # Script CLI (chặn gọi qua web) xóa user status = 0 quá 24h
    └── log/
        └── .gitkeep                # Chứa delete_inactive_users.log khi chạy cron

```

---

## 3. Thư mục Frontend (`frontend/`)

Khởi tạo bằng Vite (`npm create vite@latest frontend -- --template react`) và cài thêm 4 thư viện cốt lõi: `react-router-dom`, `axios`, `chart.js`, `react-chartjs-2` (hoặc thêm Tailwind CSS / Bootstrap 5 tùy nhóm).

```text
frontend/
├── index.html
├── package.json
├── vite.config.js                  # Cấu hình proxy /api và /web về PHP để tránh CORS & giữ cookie session
└── src/
    ├── main.jsx
    ├── App.jsx                     # Khai báo toàn bộ route (Admin, User, Public)
    ├── index.css                   # Màu sắc chung theo bản HTML mẫu (nhãn Lead, Khách hàng, Quá hạn)
    │
    ├── api/
    │   ├── axiosClient.js          # Instance Axios dùng chung (withCredentials: true, tự đá về /login khi 401)
    │   ├── authApi.js              # [Người 1] Login, logout, me, forgotPassword
    │   ├── adminApi.js             # [Người 1] Lấy danh sách user, khóa/mở/xóa/reset
    │   ├── userApi.js              # [Người 1] Đăng ký, kích hoạt, hồ sơ, đổi MK
    │   ├── customerApi.js          # [Người 2] CRUD khách hàng, chăm sóc, import CSV
    │   ├── orderApi.js             # [Người 3] CRUD đơn hàng, nhắc việc trang chủ
    │   └── reportApi.js            # [Người 3] Lấy dữ liệu báo cáo theo khoảng tháng
    │
    ├── context/
    │   └── AuthContext.jsx         # [Người 1] Lưu state user/admin, tự gọi /api/auth/me.php khi tải lại trang
    │
    ├── components/
    │   ├── layout/
    │   │   ├── MainLayout.jsx      # Khung trang gồm Header (avatar tròn 32x32, menu con) + nội dung
    │   │   └── ProtectedRoute.jsx  # Chặn truy cập sai quyền (admin/user) ở phía UI
    │   └── common/
    │       ├── ImageModal.jsx      # Popup xem ảnh avatar cỡ lớn (dùng chung ở bảng danh sách)
    │       ├── ConfirmDialog.jsx   # Hộp thoại xác nhận xóa / khóa / reset mật khẩu
    │       ├── Pagination.jsx      # Phân trang 10 / 20 dòng
    │       └── StepBar.jsx         # Thanh hiển thị 3 bước: Nhập thông tin -> Xác nhận -> Hoàn tất
    │
    ├── pages/
    │   ├── auth/                   # [Người 1]
    │   │   ├── LoginPage.jsx       # No1 - Đăng nhập gộp
    │   │   ├── ForgotPasswordPage.jsx # No1 - Gửi yêu cầu reset MK
    │   │   ├── RegisterPage.jsx    # No3 - Đăng ký (3 bước)
    │   │   └── ActivatePage.jsx    # No4 - Đọc ?token=... trên URL và gọi API kích hoạt
    │   │
    │   ├── admin/                  # [Người 1]
    │   │   ├── AdminHomePage.jsx   # No1 - Trang chủ Admin
    │   │   └── UserListPage.jsx    # No2 - Quản lý user
    │   │
    │   ├── user/
    │   │   ├── UserHomePage.jsx    # [Người 1 + 3] No1 - Menu User + 2 khối Nhắc việc
    │   │   └── ProfilePage.jsx     # [Người 1] No5 - Sửa hồ sơ & Đổi mật khẩu
    │   │
    │   ├── customers/              # [Người 2]
    │   │   ├── CustomerListPage.jsx     # No6 - Tìm kiếm & nút Export CSV
    │   │   ├── CustomerFormPage.jsx     # No7 & No8 - Thêm/Sửa khách hàng (3 bước)
    │   │   ├── CustomerDetailPage.jsx   # No9 - Chi tiết KH + thẻ số liệu + lịch sử + đơn hàng
    │   │   ├── ActivityModal.jsx        # No9 - Popup Thêm chăm sóc
    │   │   └── CustomerImportPage.jsx   # No10 - Import CSV (3 bước: Chọn tệp -> Kết quả -> Hoàn tất)
    │   │
    │   ├── orders/                 # [Người 3]
    │   │   ├── OrderListPage.jsx   # No11 - Tìm kiếm đơn hàng + dòng tổng
    │   │   └── OrderFormPage.jsx   # No12 & No13 - Thêm/Sửa đơn hàng (3 bước)
    │   │
    │   └── report/                 # [Người 3]
    │       └── ReportPage.jsx      # No14 - Bộ lọc tháng, 7 thẻ KPI, 4 biểu đồ Chart.js & Top 5
    │
    └── utils/
        ├── format.js               # Format tiền VNĐ, ngày giờ (Y-m-d H:i), tính quá hạn N ngày
        └── constants.js            # Map nhãn & màu trạng thái (Lead/KH, trạng thái thanh toán, hình thức chăm sóc)

```

---

## 4. Điểm chốt kỹ thuật cần làm ngay ngày đầu

1. **Cấu hình Proxy trong `frontend/vite.config.js`:** Trỏ `/api` và `/web` sang địa chỉ chạy PHP cục bộ (ví dụ `http://localhost/final-api` hoặc `[http://127.0.0.1:8000](http://127.0.0.1:8000)`). Nhờ vậy React gọi `/api/auth/login.php` và hiển thị ảnh `/web/avatar/xxx.jpg` đều hoạt động như cùng một nguồn, không mất cookie `PHPSESSID` và không phải cấu hình CORS rườm rà.
2. **Dùng chung Form Thêm & Sửa:** `CustomerFormPage.jsx` (No7 + No8) và `OrderFormPage.jsx` (No12 + No13) chỉ khác nhau ở việc có `:id` trên URL hay không, dùng chung 1 component sẽ giảm một nửa công sức viết lại validate và giao diện 3 bước.


3. **Tránh xung đột Git cho 3 người:** Mỗi người chỉ code trong thư mục con riêng (`api/<module>/` và `src/pages/<module>/`). Chỉ có 2 file dùng chung là `App.jsx` và `sql/schema.sql`, nên chốt trước ngày đầu rồi mới tách nhánh `feature/auth`, `feature/customers`, `feature/orders-report`.

---

## 5. Hợp đồng kỹ thuật (đọc trước khi code)

**Bắt buộc:** [docs/CONTRACT.md](docs/CONTRACT.md) — chốt sẵn thư viện nền, chuẩn JSON, HTTP code, session, route và cách gọi API ở frontend.

Tóm tắt 4 quy tắc:

1. Mọi API chỉ cần `require_once __DIR__ . '/../../app/common/auth.php';` — `db.php` (PDO + `session_start()`) và `response.php` tự được nạp kèm.
2. `requireUser()` / `requireAdmin()` đã lo phần quyền và tự `exit` khi lỗi — **không** tự kiểm tra `$_SESSION` nữa.
3. Trả dữ liệu bằng `jsonSuccess($data)`; lỗi theo trường bằng `jsonValidation(['field' => 'thông báo'])`.
4. Frontend gọi qua `axiosClient` (đã unwrap) → `const { data } = await api.x()`; đọc lỗi validate ở `err.errors`.

### Cài đặt nhanh trên máy cá nhân

```bash
cd final-api
cp .env.example .env                       # .env bị gitignore, ai cũng phải tự tạo

# Chưa có composer trong máy -> tải bản local (không cần sudo), chỉ làm 1 lần
curl -sS https://getcomposer.org/installer -o /tmp/composer-setup.php
/opt/lampp/bin/php /tmp/composer-setup.php --install-dir=. --filename=composer.phar
/opt/lampp/bin/php composer.phar install   # tạo vendor/ cho PHPMailer

sudo ln -sfn "$PWD" /opt/lampp/htdocs/final-api

cd ../frontend && npm install && npm run dev
```

Khi dev để `MAIL_DRIVER=log` trong `.env`: email (link kích hoạt, mật khẩu reset) ghi vào `final-api/batch/log/mail.log` thay vì gửi thật.

Nếu XAMPP báo session không ghi được (`/opt/lampp/temp` bị chặn quyền), `db.php` tự chuyển sang thư mục dự phòng. Muốn ép đường dẫn khác thì thêm `SESSION_SAVE_PATH=/đường/dẫn/ghi/được` vào `.env`.
