# TASK 01A — Database Foundation (Thành viên 3)

Phạm vi: `schema.sql`, `seed.sql`, `verify.sql` và tài liệu này. Phân công theo
`docs/TASK_ASSIGNMENT.md`; cấu trúc theo mục DB của đặc tả No3, không theo TODO cũ.

## Import vào database sạch

Dùng database mới, tên chưa tồn tại. Không import vào database đang có dữ liệu.
Các file không chứa DROP TABLE, TRUNCATE, reset database hoặc tắt FK. Schema dùng
DDL có implicit commit; nếu import lỗi, dừng và kiểm tra, không chạy tiếp seed.
Seed không idempotent: chạy lần hai sẽ báo trùng khóa, không ghi đè dữ liệu.

Ví dụ mở CLI XAMPP từ thư mục repository (thay đường dẫn executable nếu cần):

```powershell
& C:/xampp/mysql/bin/mysql.exe --default-character-set=utf8mb4 --user=root --password
```

Trong CLI, chạy từng bước, chỉ tiếp tục khi bước trước không có lỗi:

```sql
CREATE DATABASE crm_no3_task01a_test_local CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE crm_no3_task01a_test_local;
SOURCE final-api/sql/schema.sql;
SOURCE final-api/sql/seed.sql;
SOURCE final-api/sql/verify.sql;
```

Để chạy lại toàn bộ import, chọn một tên database mới. Không dùng `--force`.
`SOURCE` ở chế độ tương tác có thể tiếp tục sau lỗi: cần đọc kết quả từng bước.
Với kiểm thử tự động, truyền nội dung SQL qua stdin cho mysql ở batch mode và
kiểm tra exit code sau mỗi file. phpMyAdmin: chọn database mới, lần lượt Import
schema rồi seed; không cần chỉnh file `.env` của ứng dụng để kiểm thử SQL.

`verify.sql` yêu cầu tên database bắt đầu bằng `crm_no3_task01a_test`; cần quyền
CREATE ROUTINE / EXECUTE / ALTER ROUTINE. File tạo ba procedure kiểm thử, chạy các
SELECT/assertion và thử ghi sai dữ liệu, rollback thay đổi DML, rồi xóa procedure.
Nếu test lỗi, procedure chính rollback và ném lại lỗi; có thể còn procedure kiểm
thử trong database thử đó. Không chạy file này trên database ứng dụng thật.
AUTO_INCREMENT có thể tăng sau test dù dữ liệu đã rollback; không dựa vào ID kế
tiếp bằng đúng số bản ghi + 1.

## Tài khoản và dữ liệu demo

Chỉ dùng local; toàn bộ tên và liên hệ là dữ liệu giả. SĐT bắt đầu bằng nhiều số 0
là fixture đúng cấu trúc 10 chữ số, không dùng làm liên hệ thật. Email thuộc
`example.test`; Facebook dùng URL ví dụ, không có thông tin cá nhân thật.

| Tài khoản | Mật khẩu demo | Trạng thái / mục đích |
|---|---|---|
| `admin001` | `DemoAdmin2026` | Admin đã kích hoạt |
| `seller.one@example.test` | `DemoCrm2026` | User hoạt động, đủ bốn trạng thái thanh toán |
| `seller.two@example.test` | `DemoCrm2026` | User hoạt động, đang yêu cầu reset, dữ liệu riêng |
| `pending@example.test` | `DemoCrm2026` | Chưa kích hoạt, token 64 ký tự còn hạn 23 giờ khi import |
| `locked@example.test` | `DemoCrm2026` | Bị khóa |

Nhóm trưởng xác nhận trong phiên TASK 01A ngày 12/12/2026: admin dùng PHP
`password_hash()` / `password_verify()`. Seed sinh hash bằng:

```php
password_hash('DemoAdmin2026', PASSWORD_BCRYPT);
password_hash('DemoCrm2026', PASSWORD_BCRYPT);
```

Admin giữ đúng `VARCHAR(64)` theo đặc tả; bcrypt dài 60 ký tự. Code tạo/cập nhật
mật khẩu admin cần chọn `PASSWORD_BCRYPT` để vừa cột này. User giữ
`VARCHAR(255)`, có thể dùng `PASSWORD_DEFAULT`. Hai bảng không bị đồng nhất độ dài
cột. Không dùng MD5/SHA-256 để xác thực các tài khoản demo này.

Seed là một transaction, gồm 1 admin / 4 users / 7 customers / 5 activities /
8 orders. Mốc báo cáo tính từ ngày đầu tháng import, đơn hàng trải sáu tháng
(tháng hiện tại và năm tháng trước), nên không có ngày đặt trong tương lai.
Hẹn chăm sóc dùng NOW() trừ ngày để luôn có dữ liệu quá hạn. Token demo cố định
phục vụ test; API đăng ký phải dùng `bin2hex(random_bytes(32))`.

## Cấu trúc và quyết định

| Bảng | Nội dung / ràng buộc |
|---|---|
| `admins` | PK id; login_id unique; password 64; actived_flag; reset_password_token |
| `users` | PK id; email unique; password 255; avatar; status 0/1/2; activation token, hạn, last_login; cờ/thời điểm reset |
| `customers` | FK user; unique `(user_id, code/email/phone)`; contact NULL; loại 1/2; hẹn tiếp, thời điểm chuyển đổi |
| `customer_activities` | FK user và FK kép `(user_id, customer_id)`; loại 1–5; thời gian/nội dung/hẹn; CASCADE khi xóa khách |
| `orders` | FK user và FK kép `(user_id, customer_id)`; mã unique theo user; ngày, sản phẩm, số lượng, tiền, trạng thái 1–4; RESTRICT khi xóa khách |

Tổng cộng 55 cột có tên/kiểu đúng mục DB, gồm `INT(10)`, `INT(1)`, `INT(6)` theo
đặc tả (độ rộng hiển thị INT không giới hạn miền giá trị). Dùng InnoDB/utf8mb4,
`utf8mb4_unicode_ci` để tương thích XAMPP; email unique không phân biệt hoa/thường.
Token activation dùng ascii_bin để so sánh chính xác. Không UNIQUE token vì No4
xóa token bằng `''`, nhiều user đã kích hoạt có cùng chuỗi rỗng là hợp lệ.

Khóa unique `(user_id, id)` trên customers là đích FK kép: ngay cả khi có cả
user và customer hợp lệ, không thể gắn order/activity vào customer của user khác.
Chặn xóa user đã có khách hàng; chặn xóa khách có bất kỳ đơn nào, kể cả đã hủy.
Không cascade dữ liệu kinh doanh khi xóa user. Index bắt đầu bằng user_id hỗ trợ
lọc hẹn, ngày tạo/chuyển đổi, loại khách, ngày đơn/trạng thái và lịch sử mới nhất.

Tiền giữ `DECIMAL(12,0)` / `DECIMAL(15,0)` theo đặc tả. CHECK kiểm soát số lượng,
đơn giá, thành tiền = quantity × unit_price ≤ 999999999999 và paid_amount theo
từng trạng thái. Đơn giá 0 / tổng 0 được phép; thanh toán một phần đòi 0 < paid <
total. Email/phone bỏ trống lưu NULL; chuỗi rỗng bị CHECK từ chối, không biến thành
một định danh unique. API chịu trách nhiệm trim/lowercase/chuẩn hóa trước khi ghi.

CHECK được thực thi trên MariaDB 10.4+ hoặc MySQL 8.0.16+; chưa xác minh thực tế
trên MySQL. Không xem CHECK là bảo đảm trên MySQL cũ bỏ qua ràng buộc này.

Không dùng trigger chuyển Lead hoặc cập nhật hẹn: API thực hiện trong transaction
theo No7/No9/No12/No13. Không FK/constraint liên bảng ép customer_type luôn theo
đơn hàng vì người dùng được tự đánh dấu, và hủy/xóa đơn không đổi khách về Lead.
DATETIME dùng giờ địa phương, session import đặt +07:00; API cần đồng bộ múi giờ
Asia/Ho_Chi_Minh, tự cập nhật `updated` khi sửa và lọc ngày theo đặc tả.

## Kết quả thực chạy

Môi trường kiểm thử: PHP CLI của XAMPP, MariaDB **10.4.32**, instance riêng chỉ
bind `127.0.0.1:13316`, datadir `%TEMP%/crm_no3_task01a_20261212`, không sử dụng
datadir/config/database của XAMPP đang có. Không đọc cấu hình kết nối thật `.env`.
Database kiểm thử hoàn chỉnh: `crm_no3_task01a_test_final_20261212`.

- Import schema vào database mới: exit 0; đủ năm bảng.
- Import seed hoàn chỉnh trực tiếp, không truyền tham số hay sửa nội dung: exit 0;
  counts 1 / 4 / 7 / 5 / 8 như trên; FK checks bật, strict SQL mode bật.
- `verify.sql`: **69 assertion PASS**, gồm FK chéo tenant/orphan, unique trong
  owner và lặp giữa owner, nhiều NULL, từ chối chuỗi rỗng, trạng thái, CHECK tiền,
  số lớn DECIMAL chính xác, xóa RESTRICT/CASCADE, kích hoạt xóa token, rollback.
- SELECT nghiệp vụ tenant 1: doanh thu **13.100.000**, đã thu **9.600.000**, còn
  nợ **3.500.000**, hai khách quá hạn; tenant 2 doanh thu **9.000.000** độc lập.
- PHP `password_verify`: đúng mật khẩu cho admin và cả bốn users, sai mật khẩu
  bị từ chối. Đây là kiểm thử hash thực tế; chưa phải kiểm thử endpoint login.
- Import seed lần hai: bị từ chối đúng lỗi 1062, counts giữ nguyên.
- Đối chiếu tĩnh tự động với bảng DB đặc tả: 55/55 tên cột và kiểu khớp.

Chưa kiểm thử: endpoint đăng nhập/kích hoạt/reset và transaction nghiệp vụ API
chuyển Lead/cập nhật hẹn (các API liên quan hiện còn TODO); MySQL server độc lập.
SQL test chỉ xác minh dữ liệu/ràng buộc và các thao tác DB, không tuyên bố các
luồng API đã PASS. Không còn câu hỏi thiết kế DB chờ xác nhận; phụ thuộc tích hợp
là code login admin dùng bcrypt đã chốt và các API thực hiện transaction đúng đặc tả.
