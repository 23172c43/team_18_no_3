# Hợp đồng kỹ thuật dùng chung — CRM No3

Tài liệu **bắt buộc đọc trước khi code** một API hoặc một trang React. Do nhóm trưởng chốt ở Ngày 1, mọi thay đổi phải báo cả nhóm.

---

## 1. Thư viện nền — nạp đúng 1 dòng

Mọi file trong `final-api/api/**/*.php` chỉ cần đúng dòng này ở đầu (nó tự kéo theo `db.php` → `response.php`, và `db.php` tự `session_start()`):

```php
<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/common/auth.php';   // api/auth, api/user, api/admin, ...
```

Số lượng `../` phụ thuộc độ sâu: `api/auth/login.php` → `../../`; `api/customers/index.php` → `../../`; nếu file nằm sâu hơn thì đếm lại. **Không** file nào tự gọi `session_start()`, `new PDO(...)` hoặc `json_encode` thủ công.

| Hàm | Việc |
|---|---|
| `db()` | PDO singleton, `utf8mb4`, exception mode |
| `env($key, $default)` | Đọc `final-api/.env` |
| `jsonSuccess($data, $message = '')` | Trả 200 `{success:true,message,data}` rồi `exit` |
| `jsonError($message, $status, $errors = [])` | Trả lỗi rồi `exit` |
| `jsonValidation($errors)` | Trả **422** + `errors` theo từng field |
| `input($key, $default)` / `requestInput()` | Gộp `$_POST` + JSON body (cache) |
| `requireMethod('POST')` | Chặn method sai (405) |
| `requireUser(): array` | 401 nếu chưa đăng nhập / bị khóa; trả `['id','email','name','avatar','role','login_at']` |
| `requireAdmin(): array` | 401/403; trả `['id','login_id','role','login_at']` |
| `currentUser()` / `currentAdmin()` | Như trên nhưng trả `null` thay vì lỗi |
| `setSessionUser($row)` / `setSessionAdmin($row)` | Ghi session (tự hủy quyền còn lại) |
| `clearSession()` | Đăng xuất hoàn toàn |
| `sendMail($to,$name,$subject,$html)` | Gửi mail; lỗi → ném `RuntimeException` |

---

## 2. Chuẩn phản hồi

```jsonc
// Thành công
{ "success": true, "message": "", "data": { ... } }

// Lỗi validate (422)
{ "success": false, "message": "Dữ liệu không hợp lệ.", "errors": { "email": "Email đã được đăng ký." } }

// Lỗi khác
{ "success": false, "message": "Không tìm thấy khách hàng." }
```

| HTTP | Khi nào |
|---|---|
| `200` | Thành công |
| `400` | Dữ liệu/nghiệp vụ sai |
| `401` | Chưa đăng nhập, hoặc tài khoản vừa bị khóa |
| `403` | Sai quyền (admin gọi API user hoặc ngược lại) |
| `404` | Không tồn tại **hoặc** không thuộc user đang đăng nhập (IDOR phải trả như nhau) |
| `405` | Sai method |
| `422` | Lỗi validate từng trường |
| `500` | Lỗi hệ thống |

> **Chống IDOR:** mọi truy vấn `customers` / `customer_activities` / `orders` **luôn** có `AND user_id = :uid` với `$uid = requireUser()['id']`. Không bao giờ nhận `user_id` từ form/URL.

---

## 3. Phiên đăng nhập

| Session key | Nội dung |
|---|---|
| `$_SESSION['user']` | `id, email, name, avatar, role='user', login_at` |
| `$_SESSION['admin']` | `id, login_id, role='admin', login_at` |

`login_at` là thời điểm đăng nhập của **phiên hiện tại** (`Y-m-d H:i`), do `login.php`
đặt một lần. `setSessionUser()`/`setSessionAdmin()` giữ nguyên giá trị cũ khi được
gọi lại từ cập nhật hồ sơ / đổi mật khẩu, nên giờ đăng nhập không bị trượt.

- Hai session **loại trừ nhau**: `setSessionUser()` sẽ `unset($_SESSION['admin'])` và ngược lại.
- Đăng nhập thành công: `session_regenerate_id(true)`.
- `requireUser()` đọc lại `users.status` **mỗi request**; `status != 1` → hủy session + 401 (test "khóa tài khoản realtime").
- API trả 401 thay vì redirect — việc chuyển trang là của React.

---

## 4. Hợp đồng `GET /api/auth/me.php`

Response `200`:

```jsonc
{
  "success": true,
  "message": "",
  "data": {
    "id": 3,
    "email": "user001@example.com",
    "name": "user001",
    "avatar": "65f0c1a2b3c4d.jpg",
    "role": "user",         // hoặc "admin": { id, login_id, role: "admin" }
    "login_at": "2026-12-15 16:12"   // Y-m-d H:i, thời điểm đăng nhập của phiên này
  }
}
```

Response `401` khi chưa đăng nhập: `{"success":false,"message":"Vui lòng đăng nhập."}`.

`avatar` là **tên tệp**, URL hiển thị = `/web/avatar/{avatar}`; rỗng → icon mặc định.

`login_at` là lý do header hiển thị được "Thời gian đăng nhập" (đặc tả No3, mục
Header: dòng đầu menu con). Response vẫn **không** chứa password hash, token hay
`status`.

---

## 5. Hợp đồng `GET /api/dashboard/reminders.php`

```jsonc
{
  "success": true,
  "message": "",
  "data": {
    "summary": {
      "need_contact_count": 3,
      "overdue_count": 1,
      "unpaid_order_count": 2,
      "unpaid_amount": 4500000
    },
    "customers": [
      { "id": 12, "code": "KH00001", "name": "Nguyễn Văn A",
        "next_contact_at": "2026-12-09 09:00:00",
        "last_activity_type": 1, "overdue_days": 2 }
    ],
    "orders": [
      { "id": 30, "order_code": "DH000001", "customer_id": 12,
        "customer_name": "Nguyễn Văn A", "order_date": "2026-11-20",
        "total_amount": 3000000, "paid_amount": 1000000, "remaining": 2000000 }
    ]
  }
}
```

`customers` tối đa 10 dòng, `orders` tối đa 10 dòng. `overdue_days = 0` nghĩa là "Hôm nay".

---

## 6. Frontend

### Gọi API

```js
import axiosClient from '../api/axiosClient';

// interceptor đã unwrap -> nhận thẳng { success, message, data }
const { data } = await axiosClient.get('/api/customers/index.php', { params });

// lỗi validate
try { ... } catch (err) { setErrors(err.errors); }  // { field: message }
```

- **Không** truyền `baseURL`/host: axios dùng proxy Vite → same-origin → giữ cookie `PHPSESSID`.
- **Không** đọc `.data.data` (đã unwrap ở interceptor).
- Upload file: truyền `FormData`, **không** set `Content-Type` thủ công (interceptor đã xử lý).

### AuthContext

```jsx
const { user, role, isAuthenticated, loading, login, logout, refresh } = useAuth();
```

`loading` phải `true` cho tới khi `me.php` trả lời. **Mọi route bảo vệ phải nằm sau `ProtectedRoute`**, không tự kiểm tra `user` trong page.

### Route

```jsx
<Route element={<ProtectedRoute role="user"><MainLayout /></ProtectedRoute>}>
  <Route path="/home" element={<UserHomePage />} />
</Route>
<Route element={<ProtectedRoute role="admin"><MainLayout /></ProtectedRoute>}>
  <Route path="/admin" element={<AdminHomePage />} />
</Route>
```

| Path | Quyền | Trang |
|---|---|---|
| `/login`, `/forgot-password`, `/register`, `/activate` | công khai | auth |
| `/home` | user | `UserHomePage` |
| `/customers`, `/customers/new`, `/customers/:id/edit`, `/customers/:id`, `/customers/import` | user | customers |
| `/orders`, `/orders/new`, `/orders/:id/edit` | user | orders |
| `/report` | user | `ReportPage` |
| `/profile` | user | `ProfilePage` |
| `/admin`, `/admin/users` | admin | admin |

---

## 7. Cấu hình môi trường máy cá nhân

```bash
cd final-api
cp .env.example .env      # .env bị gitignore, ai cũng phải tự tạo
/opt/lampp/bin/php composer.phar install    # tạo vendor/ (PHPMailer)
sudo ln -sfn "$PWD" /opt/lampp/htdocs/final-api
```

`MAIL_DRIVER=log` khi dev: email ghi vào `final-api/batch/log/mail.log`, lấy link kích hoạt ở đó. Chỉ đổi sang `smtp` khi demo.

PHP của máy này nằm trong XAMPP, không có trong `PATH` → luôn dùng `/opt/lampp/bin/php`.

Nếu XAMPP báo session không ghi được (`/opt/lampp/temp` bị chặn quyền), `db.php` tự chuyển sang thư mục dự phòng; muốn ép đường dẫn khác thì thêm `SESSION_SAVE_PATH=/đường/dẫn/ghi/được` vào `.env`.
