# TASK 01A — Database Foundation (Thành viên 3)

Phạm vi: `schema.sql`, `seed.sql`, `verify.sql` và tài liệu này. Phân công theo
`docs/TASK_ASSIGNMENT.md`; cấu trúc theo mục DB của đặc tả No3, không theo TODO cũ.

## Import vào database sạch

Dùng database mới, tên chưa tồn tại. Không import vào database đang có dữ liệu.
Các file không chứa DROP TABLE, TRUNCATE, reset database hoặc tắt FK. Schema dùng
DDL có implicit commit; nếu import lỗi, dừng và kiểm tra, không chạy tiếp seed.
Seed không idempotent: chạy lần hai sẽ báo trùng khóa, không ghi đè dữ liệu.
Seed dùng procedure tạm `task01a_seed` với EXIT HANDLER: lỗi SQL khi INSERT sẽ
ROLLBACK rồi RESIGNAL, nên trình import tiếp tục sau lỗi cũng không COMMIT dữ
liệu một phần. Procedure chỉ phục vụ import, được xóa khi chạy thành công, không
thêm bảng vào mô hình. Cần quyền CREATE ROUTINE / EXECUTE / ALTER ROUTINE cho cả
seed lẫn verify. Nếu client dừng ngay khi CALL lỗi, procedure có thể còn trong
database thử; chọn database mới cho lần import tiếp theo.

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
- `verify.sql` ban đầu: **69 assertion PASS**, gồm FK chéo tenant/orphan, unique trong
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

## SELF-REVIEW TASK 01A

Kết quả sau sửa: **PASS**, không còn lỗi blocking trong phạm vi DB. Chỉ sửa
`seed.sql`, `verify.sql`, tài liệu này; schema giữ nguyên. Hai commit ban đầu
`4fddad4`, `1a9b579` chỉ thay đổi bốn file trong `final-api/sql/`.

**Blocking đã sửa — seed có thể commit một phần nếu importer tiếp tục sau lỗi.**
Đã tái hiện trên bản cũ bằng trigger chủ động báo lỗi khi INSERT orders: chạy
importer tiếp tục sau lỗi để mô phỏng SOURCE tương tác, counts còn
`1 / 4 / 7 / 5 / 0`. START TRANSACTION đơn thuần không tự rollback mọi lỗi
statement; COMMIT phía sau vẫn có thể ghi các statement đã thành công. Bản mới
đưa toàn bộ INSERT vào procedure có EXIT HANDLER ROLLBACK + RESIGNAL; COMMIT
chỉ chạy khi mọi INSERT thành công.

**Nonblocking đã cải thiện — thiếu một số phép kiểm tra hồi quy.** Verify ban đầu
có điều kiện thật và SIGNAL khi sai, không chỉ in PASS; tuy nhiên thiếu thử INSERT
chéo owner và kiểm tra giá trị sau rollback. Đã thêm các trường hợp đó, kiểm tra
FK được bật, NOT NULL, thời gian seed và ngày chuyển đổi. Hiện có **78 assertion**.

Đối chiếu trực tiếp mục DB: 55/55 trường khớp metadata thực tế về tên, kiểu,
nullable/default, AUTO_INCREMENT và ON UPDATE. Các default số được nêu trong
đặc tả đều khớp: admin.actived_flag=1, users.status=0/reset_requested=0,
customers.customer_type=1, orders.payment_status=1/paid_amount=0. `id` là
AUTO_INCREMENT bắt đầu từ 1, không phải DEFAULT 1 lặp cho mọi dòng. Default khác
(CURRENT_TIMESTAMP, avatar rỗng, nullable NULL) là lựa chọn hỗ trợ API, vì đặc tả
không quy định default cho những ô này.

| Bảng | Trường nullable (các trường còn lại NOT NULL) |
|---|---|
| admins | reset_password_token |
| users | activation_token, token_expired, last_login, reset_requested_at |
| customers | email, phone, facebook_url, note, next_contact_at, converted_at |
| customer_activities | next_contact_at |
| orders | note |

Metadata thực tế có 5 PK, 5 FK, 15 CHECK và 23 index (gồm PK/UNIQUE). Đã kiểm tra
thứ tự cột trong từng index, đặc biệt FK kép tham chiếu đúng
`customers(user_id,id)`, RESTRICT/CASCADE như mô tả phía trên. Các ràng buộc bắt
buộc ở DB giữ đúng mô hình; định dạng email/Facebook, tên/nội dung không rỗng,
ngày không ở tương lai, chuẩn hóa liên hệ và transaction chuyển Lead/cập nhật
hẹn vẫn là validation/nghiệp vụ phía API theo đặc tả, không có trigger tự xử lý.

Bằng chứng chạy lại trên MariaDB 10.4.32, cùng instance tạm cổng 13316:

- Database mới `crm_no3_task01a_test_review_fixed`: import schema/seed exit 0,
  counts `1 / 4 / 7 / 5 / 8`; verify exit 0, **78 PASS**, không còn routine tạm.
- Cố ý thay kỳ vọng doanh thu 13100000 thành 13100001 trong bản test chỉ nằm
  trong bộ nhớ: exit 1, lỗi 1644. Chứng minh assertion không in PASS vô điều kiện.
- Bỏ guard FK chỉ trong bản test trong bộ nhớ và tắt kiểm tra FK trong session:
  thao tác chéo owner không bị chặn, helper lập tức báo lỗi 1644
  `reject errno 1452`, rollback giữ counts gốc. Không sửa schema hay file verify
  được commit để làm phép thử này.
- Bản seed mới với trigger lỗi ở orders: cả importer dừng lẫn tiếp tục sau lỗi
  đều để counts `0 / 0 / 0 / 0 / 0`, kiểm tra bằng kết nối mới sau khi import.
- DB thử có sẵn một user: lỗi trùng user sau INSERT admin rollback admin, giữ
  nguyên user/mật khẩu có sẵn; counts `0 / 1 / 0 / 0 / 0`.
- PHP xác minh lại hash đọc từ DB: admin và bốn users đúng mật khẩu demo, sai
  mật khẩu bị từ chối. `login.php` hiện vẫn TODO nên chưa test được endpoint.

Tái lập phép thử lỗi seed (chỉ trong database kiểm thử mới đã import schema,
chưa import seed): tạo trigger dưới đây rồi import seed. Phải thấy lỗi
`review injected order failure`; kết nối lại để kiểm tra năm bảng đều rỗng.
`--force` chỉ dùng trong kiểm thử lỗi có chủ đích này, không dùng để import thật.

```sql
CREATE TRIGGER review_fail_order BEFORE INSERT ON orders
FOR EACH ROW SIGNAL SQLSTATE '45000'
SET MESSAGE_TEXT = 'review injected order failure';
```

Điểm cần nhóm trưởng phối hợp (nonblocking cho TASK 01A):

- Hiện đặc tả vẫn ghi admin dùng “cơ chế cũ”; xác nhận bcrypt trong phiên trước
  được ghi tại đây. `login.php` cần tìm users trước, rồi admins có actived_flag=1,
  dùng password_verify; mọi hash admin được tạo mới phải vừa VARCHAR(64).
- TASK_ASSIGNMENT mục 3.2.7 ghi reset_requested=1 sau admin reset, nhưng đặc tả
  No2 yêu cầu reset_requested=0 khi reset thành công. Cần thống nhất tài liệu và
  code theo đặc tả; schema/seed không thay đổi ý nghĩa cờ này.
- Cần kiểm thử tích hợp API khi login/activation/reset và transaction chuyển Lead,
  cập nhật hẹn đã triển khai. MySQL server độc lập vẫn chưa được chạy thử.

TASK 01A đủ điều kiện chuyển sang TASK 01B; vòng review này không triển khai 01B.
