# TASK 02 — Orders Backend / hợp đồng cho TASK 03

Phạm vi production: `index.php`, `save.php`, `delete.php` trong thư mục Orders.
Dùng nguyên `auth.php`, `db()`, `requestInput()`, `requireMethod()`, `requireUser()`
và các hàm JSON chung. Không sửa Auth, Customers, helpers, schema hay React.
Tham chiếu No11–No13, TASK_ASSIGNMENT và CONTRACT hiện có.

## Quy ước HTTP / JSON

Mọi endpoint chỉ cho User hoạt động. Admin hợp lệ bị chặn bằng `currentAdmin()`
với 403 trước khi gọi `requireUser()`; anonymous, user chưa kích hoạt/bị khóa là
401. Cách này giữ nguyên helper chung (requireUser hiện trả 401 cho mọi trường
hợp không có user). Method sai trả 405. Validation trả 422 kèm `errors`; ID đơn
không tồn tại hoặc của người khác cùng trả 404 và cùng message. Lỗi DB trả 500
chung, không đưa SQL/connection/exception ra client. Chi tiết lỗi chỉ ghi server log.

Envelope dùng CONTRACT:

```json
{"success":true,"message":"","data":{}}
```

Tiền là **chuỗi số nguyên đồng** trong JSON (PDO DECIMAL), gồm cả totals. ID,
quantity, payment_status và pagination là số nguyên JSON. TASK 03 dùng
`formatCurrency()` hiện có; không parse tiền bằng float để tính lại ở client.

## GET index.php — danh sách No11

| Query | Ý nghĩa |
|---|---|
| `customer` | Tìm literal substring trong code hoặc name của khách; tối đa 100 ký tự |
| `product_name` | Tìm literal substring trong tên sản phẩm; tối đa 200 ký tự |
| `payment_status` | CSV `1,2` hoặc `payment_status[]=1&payment_status[]=2`; rỗng = mọi trạng thái |
| `date_from`, `date_to` | YYYY-MM-DD, inclusive; from phải ≤ to |
| `page` | Số nguyên dương, mặc định 1 |
| `page_size` | 10 hoặc 20, mặc định 10 |

Ví dụ: `/api/orders/index.php?payment_status=1,2&page=1&page_size=10`.
Không đọc user_id từ query. LIKE dùng prepared statements và escape `%`, `_`,
`!` để tìm đúng dữ liệu người dùng nhập. Placeholder code/name riêng biệt để
tương thích native PDO prepare. Sort `order_date DESC, id DESC`.

```json
{
  "success":true,"message":"",
  "data":{
    "items":[{"id":5,"user_id":1,"customer_id":1,"order_code":"DH000005",
      "order_date":"2026-11-01","product_name":"Demo training","quantity":2,
      "unit_price":"750000","total_amount":"1500000","payment_status":1,
      "paid_amount":"0","note":"Outstanding: 1500000.",
      "customer_code":"KH00001","customer_name":"Demo Studio Alpha"}],
    "pagination":{"page":1,"page_size":10,"total":2,"total_pages":1},
    "totals":{"total_amount":"4500000","paid_amount":"1000000","remaining_amount":"3500000"}
  }
}
```

Ví dụ rút gọn items; thực tế mỗi item có đủ các cột orders, gồm created/updated,
và customer_code/customer_name. Dòng tổng tính trên **toàn bộ bộ lọc**, trước
LIMIT. Total amount bỏ đơn hủy; paid amount cộng tiền đã thu; remaining amount
chỉ cộng total-paid của trạng thái 1/2. Read transaction giữ summary và trang
đồng nhất với snapshot mặc định REPEATABLE READ của InnoDB/XAMPP.

Không có dữ liệu: items=[], tổng tiền "0", total=0, total_pages=1, page=1.
Trang quá lớn được clamp về trang cuối. Bộ lọc/page/page_size sai trả 422, không
âm thầm sửa giá trị đầu vào (trừ clamp một page dương vượt số trang hiện có).

## GET index.php?id=123 — tải đơn cho màn sửa No13

Trả `data.order` với đầy đủ cột orders, customer_code/customer_name; luôn scope
id + user_id. Không tạo endpoint detail mới. ID sai định dạng là 422, không tồn
tại/khác chủ là 404. Chế độ này không áp dụng bộ lọc danh sách.

## GET index.php?mode=customers — lựa chọn khách hàng cho No12/No13

Dùng `customer`, `page`, `page_size` như trên. Trả `data.items` gồm
`{id,code,name,customer_type}` và `data.pagination`, không có totals. Lấy cả Lead
và Khách hàng của user, kể cả người chưa có đơn; sort name ASC, id ASC. Form có
thể tìm mã/tên và phân trang, không cần tải toàn bộ khách hàng hay endpoint mới.
Không kết hợp `id` với `mode=customers`. Không dùng bộ lọc order cho chế độ này.

## POST save.php — hai pha No12/No13

Thêm: bỏ `id` hoặc gửi null. Sửa: gửi id số nguyên dương. `phase` bắt buộc là
`validate` hoặc `commit`; commit gửi lại toàn bộ các trường để kiểm tra lại.
Nhận JSON hoặc form qua helper requestInput hiện có.

```json
{
  "phase":"validate",
  "customer_id":4,
  "order_date":"2026-12-12",
  "product_name":"Gói hỗ trợ",
  "quantity":2,
  "unit_price":"1000000",
  "payment_status":2,
  "paid_amount":"500000",
  "note":null
}
```

Response:

```json
{
  "success":true,"message":"",
  "data":{"phase":"validate","order":{
    "id":null,"order_code":null,"customer_id":4,"customer_code":"KH00004",
    "customer_name":"Demo Lead Social","order_date":"2026-12-12",
    "product_name":"Gói hỗ trợ","quantity":2,"unit_price":"1000000",
    "total_amount":"2000000","payment_status":2,"paid_amount":"500000","note":null
  }}
}
```

Đổi phase sang commit để ghi DB. Thành công trả cùng cấu trúc order đã chuẩn hóa,
phase="commit", id và mã thật; message "Đã tạo đơn hàng." hoặc "Đã cập nhật đơn hàng.".
Validate không ghi đơn, đổi khách hay giữ chỗ mã. Sửa ở pha validate trả mã đang có.
Commit kiểm tra lại id + owner, khách hàng + owner và dữ liệu trong transaction.
Không dùng kết quả validate trước làm bằng chứng quyền sở hữu.

- Ngày exact YYYY-MM-DD hợp lệ, năm 1000–9999 theo miền DATE, không sau hôm nay
  tại Asia/Ho_Chi_Minh. Kết nối save đặt time_zone +07:00 để NOW/default timestamp
  cùng giờ Việt Nam, kể cả MySQL server mặc định UTC.
- Tên sản phẩm trim, bắt buộc, ≤200 ký tự UTF-8; ghi chú null hoặc ≤1000 ký tự.
- Integer nhận JSON int hoặc chuỗi chỉ chứa chữ số. Không nhận float/bool,
  dấu +/-/phân cách, scientific notation, array/object. Kiểm tra độ lớn bằng
  chuỗi trước khi cast; yêu cầu PHP 64-bit để nhân số nguyên an toàn.
- quantity 1..100000, unit_price 0..1000000000, total≤999999999999; tiền server
  tính lại. `user_id`, `order_code`, `total_amount` do client gửi bị bỏ qua.
- payment_status 1/4 lưu paid=0, 3 lưu paid=total, 2 đòi 0<paid<total. paid gửi
  lên vẫn phải là integer hợp lệ nếu không rỗng; không dùng số âm/thập phân.
- Khách đang Lead và đơn không hủy: chuyển customer_type=2, converted_at=NOW()
  cùng transaction. Không ghi lại thời điểm của khách đã chuyển đổi, không đổi
  ngược Lead khi hủy/xóa đơn. Sửa sang khách khác áp dụng quy tắc cho khách mới.

### Sinh mã và concurrency

Local helpers.php còn TODO; bản origin/main dùng `ORDER BY id DESC`, không bảo
đảm hậu tố lớn nhất. Theo ngoại lệ TASK 02, allocator nằm ngay save.php, không
chép/sửa helper chung:

1. Begin transaction, khóa dòng users.id của owner bằng FOR UPDATE, kiểm tra status.
2. Khi sửa, khóa đơn id + user_id; khóa khách id + user_id.
3. Khi thêm, MAX hậu tố của mã chuẩn `^DH[0-9]{6}$` trong phạm vi user + 1.
4. Ghi chuyển đổi và đơn; commit rồi nhả khóa. UNIQUE(user_id,order_code) là lớp
   bảo vệ cuối. Khi hết DH999999 trả 400, không tạo mã bảy chữ số.

Khóa user là điểm đồng bộ ổn định ngay cả khi user chưa có đơn; mọi save qua
endpoint này dùng cùng thứ tự lock. Vì không có bảng sequence mới, xóa mã lớn
nhất có thể khiến lần sau dùng lại mã đó — đúng quy tắc MAX mã hiện có + 1.
Các writer/import khác muốn tạo đơn phải tuân thủ cùng khóa user; helper chung
chưa có bảo đảm đó. Khi writer khác gây unique collision, API trả 500 chung và
rollback đầy đủ; client có thể tải lại/thử lại. Không tự retry cả transaction hay
thông báo thành công sau lỗi; request trùng do client gửi lại chưa có idempotency.

## POST delete.php

Body `{"id":123}`. DELETE luôn kèm id và session user_id. Thành công:
`{"success":true,"message":"Đã xóa đơn hàng.","data":{"id":123}}`.
Không có order trả 404; id không hợp lệ 422. Không cập nhật customers.

## Tái chạy trên Windows/XAMPP

Yêu cầu PHP 8.x 64-bit có pdo_mysql, mbstring; XAMPP MariaDB gồm mysql.exe,
mysqld.exe, mysql_install_db.exe; Python 3 (chỉ thư viện chuẩn).

```powershell
python final-api/api/orders/tests/run_orders.py
# Hoặc chỉ định đường dẫn:
python final-api/api/orders/tests/run_orders.py --php C:/xampp/php/php.exe --mysql-bin C:/xampp/mysql/bin
# Debug một bài:
python final-api/api/orders/tests/run_orders.py --test test_15_actual_concurrency_empty_tenant_two_http_workers
Get-ChildItem final-api/api/orders/*.php,final-api/api/orders/tests/*.php | ForEach-Object { & C:/xampp/php/php.exe -l $_.FullName }
```

Runner tạo thư mục mới `%TEMP%/crm_orders_test_*`, khởi tạo datadir riêng, bind
127.0.0.1 trên cổng trống, import schema + seed vào **DB mới cho mỗi test**. Webroot
là bản sao ba endpoint và common, `.env` tự tạo riêng. Không đọc/sửa `.env` thật,
không khởi động dịch vụ XAMPP thật, không dùng database có sẵn, không reset/clean
repository. Log/datadir giữ trong thư mục ARTIFACTS được in ra; các process do
runner tạo được dừng ở finally. Không có dependencies Python bổ sung.

Session fixture chỉ chạy CLI, dùng setSessionUser/setSessionAdmin thật, ghi file
session trong thư mục test. Fixture không được copy vào webroot: không có HTTP
bypass hay endpoint đăng nhập giả. Tests gửi cookie session qua HTTP thật.

Concurrency dùng hai PHP HTTP server độc lập, hai session khác nhau cùng một user
mới chưa có đơn. Một kết nối giữ khóa user tạm thời; test đòi thấy hai transaction
khác nhau ở trạng thái LOCK WAIT trong INNODB_TRX trước khi nhả khóa. Sau đó cả hai
HTTP request phải 200, mã DH000001/DH000002, không mất đơn hay đổi owner.
INNODB_LOCK_WAITS có thể không hiển thị đủ cạnh queue trên MariaDB 10.4, nên không
dùng số cạnh làm số transaction. Không dùng PHP session lock để giả lập concurrency.

Tests cũng cố ý tạo trigger gây lỗi INSERT/UPDATE và ép trùng mã để chứng minh
rollback order + chuyển đổi Lead, không chỉ kiểm tra schema độc lập. Các HTTP 500
trong bài fault injection là lỗi mong đợi; test phải xác minh JSON không lộ SQL.

## Kết quả thực chạy TASK 02

Lượt cuối: PHP **8.2.12**, MariaDB **10.4.32**, **16 test PASS / 0 FAIL / 0 BLOCKED**,
10.731 giây phần suite. Hai server ghi **141 response HTTP** (gồm hai health check).
Không có PHP Warning/Fatal/Notice/Parse error trong HTTP log. Bốn file PHP
(ba endpoint và fixture CLI) đều `php -l` thành công.

Artifact cuối: `%TEMP%/crm_orders_test_kru_4l47`, gồm `http-0.log`, `http-1.log`,
`mariadb.log`, bản sao endpoint/common, sessions và datadir kiểm thử. Không copy
hay đưa các artifact/binary/session vào Git. Các process thử đã được dừng.

| Test | Kết quả |
|---|---|
| 01. Seed, list, filter, totals theo user | PASS |
| 02. Phân trang 10/20, trang vượt, filter sai | PASS |
| 03. Detail và danh sách khách cho form | PASS |
| 04. Validate không ghi DB, không giữ mã | PASS |
| 05. Bốn trạng thái, tiền server, Lead, đơn 0 đồng | PASS |
| 06. Sửa giữ mã/thời điểm chuyển đổi, hủy không đổi ngược Lead | PASS |
| 07. Xóa, ID sai và giữ phân loại khách | PASS |
| 08. IDOR giữa hai user | PASS |
| 09. Anonymous/admin/pending/locked và method sai | PASS |
| 10. Số sai/overflow, ngày sai/tương lai, Unicode, thiếu trường | PASS |
| 11. SQL injection, LIKE literal, dữ liệu text chứa dấu SQL | PASS |
| 12. MAX hậu tố khác thứ tự id, phạm vi user, hết mã | PASS |
| 13. Rollback INSERT/UPDATE và Lead khi DB lỗi | PASS |
| 14. Commit kiểm tra lại owner/tồn tại sau validate | PASS |
| 15. Hai HTTP worker/session, hai transaction LOCK WAIT, mã 000001/000002 | PASS |
| 16. Unique collision rollback cả chuyển đổi Lead | PASS |

Số tiền seed user 1 qua HTTP: doanh thu 13100000, đã thu 9600000, còn nợ 3500000.
Filter trạng thái 1/2: thành tiền 4500000, đã thu 1000000, còn nợ 3500000.
User 2 độc lập có doanh thu 9000000. Các giá trị trả về được assert, không chỉ in PASS.

Không còn blocker cho TASK 02. Phụ thuộc tích hợp: nhóm trưởng hoàn thiện login
thật để kiểm thử luồng đăng nhập end-to-end (bài này dùng session fixture CLI đã
được phép), frontend TASK 03 dùng hợp đồng trên. Thành viên 2 cần thống nhất
allocator/khóa user nếu sau này có writer khác tạo đơn. Blocker StepBar của TASK
01B không nằm trên đường thực thi các API Orders này. Chưa triển khai TASK 03.
