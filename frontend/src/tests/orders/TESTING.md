# TASK 03 — Orders Frontend

Production chỉ sửa `src/api/orderApi.js`, `src/pages/orders/OrderListPage.jsx`,
`src/pages/orders/OrderFormPage.jsx`. Không sửa backend TASK 02, schema, Auth,
component chung, CSS, Router hoặc các module khác. Hợp đồng backend nằm tại
`final-api/api/orders/TESTING.md`.

## Các luồng đã triển khai

- Sáu hàm API client dùng axiosClient hiện có, cookie/base URL giữ nguyên,
  nhận envelope `{success,message,data}`. Chỉ gửi trường được phép, phase do
  validateOrder/saveOrder quyết định; không gửi user_id/mã/tổng do client định nghĩa.
- List dùng query URL cho bộ lọc đã áp dụng, còn input là bản nháp. Chỉ search
  khi submit; paging/size đổi query. Mỗi GET có AbortController và sequence guard.
  Totals dùng giá trị API, không cộng từ trang hiện tại. Tiền nguyên vượt
  MAX_SAFE_INTEGER dùng Intl + BigInt để format chính xác.
- Xóa có Cancel/ESC, khóa thao tác khi request đang chạy, khôi phục focus về nút
  mở dialog. Thành công mới refresh list/totals/pagination; backend clamp trang
  vượt khi xóa trang cuối. Không tự retry request ghi khi lỗi mạng.
- Form thêm/sửa dùng cùng component, ba bước. Tiền/số lượng giữ raw string;
  kiểm tra digit/range trước BigInt. Preview chỉ để xem. Xác nhận gọi backend
  validate, hiển thị dữ liệu chuẩn hóa; commit gửi toàn bộ trường chỉnh sửa từ
  response validate. 422 giữ input và hiển thị lỗi cạnh field. 500 giữ xác nhận
  để thử lại hoặc quay về sửa, không báo hoàn tất giả. Ref chặn submit trùng.
- Customer picker tìm mã/tên, phân trang, giữ lựa chọn khi chuyển trang tìm kiếm.
  New?customer_id=... chỉ preselect từ options thuộc user. Vì API hiện không có
  filter customer ID, một preselect nằm ngoài trang đầu sẽ được tìm qua các trang
  còn lại tới khi thấy; không tạo option từ URL chưa xác minh. Edit dùng thông tin
  khách từ getOrder đã scope owner. ID không khả dụng có thông báo rõ ràng.
- Dùng CSS chung, semantic labels/table, vùng bảng cuộn ngang bên trong viewport,
  không render HTML từ nội dung khách/sản phẩm/ghi chú. Sửa mã đơn không có input.

## Giới hạn component chung / Auth

Trên branch hiện tại StepBar, ConfirmDialog, Pagination vẫn là TODO không có
default export. `origin/main` tại `f03c43f` có ConfirmDialog/Pagination hợp lệ,
nhưng **StepBar thiếu dấu } đóng hàm**, esbuild báo Unexpected end of file.
Không sửa/copy các file đó hay merge main để né phạm vi công việc.

Orders dùng namespace bridge: có default export thì dùng component chung.
Trong lúc chưa tích hợp, fallback chỉ nằm trong ba file Orders được giao:
native dialog cho xác nhận xóa, nav/select phân trang và danh sách các bước.
Không có dữ liệu nghiệp vụ giả hay Auth giả trong production. Fallback không
thể che lỗi parse nếu sau này merge một StepBar có cú pháp hỏng; cần TV2 sửa trước.
OrderPagination được dùng lại trong cả List/Form để giữ bridge thống nhất.

Browser test có nạp **nguyên mã ConfirmDialog/Pagination từ git origin/main**,
chuyển JSX bằng esbuild vào response module test để kiểm tra default export thật
thay fallback, không sửa working tree. StepBar readiness có test riêng, hiện
BLOCKED/SKIP có lý do, không được tính PASS.

Auth endpoints còn TODO, đặc biệt auth/me.php. Mọi test browser đều nói rõ me
là fixture; phân quyền backend Orders vẫn là requireUser thật trong bài real.
Chưa thể kết luận login → ứng dụng toàn hệ thống PASS.

## Tái chạy

Trong `frontend/`, dependencies theo lockfile hiện có; không thêm UI/test framework.

```powershell
npm run build
node --test src/tests/orders/orderApi.test.mjs
# Mở Vite trong terminal riêng:
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Browser cần playwright-core và Chromium đã cài. Nếu chưa nằm trong node_modules,
trỏ PLAYWRIGHT_MODULE tới index.mjs của bản cài sẵn; không cần đổi package.json.

```powershell
$env:PLAYWRIGHT_MODULE='C:/tools/playwright-core/index.mjs' # thay bằng đường dẫn bản cài sẵn
$env:CHROMIUM_EXECUTABLE='C:/tools/chromium/chrome.exe'   # hoặc bỏ nếu Playwright tự tìm được
$env:CRM_TEST_URL='http://127.0.0.1:5173'
$env:CRM_SCREENSHOT_DIR=$env:TEMP                       # tùy chọn ảnh mobile
node --test src/tests/orders/orders.browser.mjs
```

Test API dùng axios adapter mock, không network. Browser suite dùng HTTP mock
cho data/status/race/422/500/401, render production pages thật; không mock các
component Orders. Các lỗi HTTP fixture cố ý (401/404/422/500) có thể tạo resource
console log. Mọi pageerror hoặc console error khác đều làm suite thất bại.

### Browser + PHP/MariaDB thật

Yêu cầu Windows/XAMPP, Python 3, PHP 8.x 64-bit có pdo_mysql và mbstring,
MariaDB tools; PLAYWRIGHT_MODULE/CHROMIUM_EXECUTABLE như trên.

```powershell
python src/tests/orders/run_real.py
# Hoặc:
python src/tests/orders/run_real.py --php C:/xampp/php/php.exe --mysql-bin C:/xampp/mysql/bin
```

Runner dùng lại Environment của TASK 02 (chỉ import để dùng, không sửa file),
tạo datadir/database/.env/session/webroot mới dưới `%TEMP%/crm_orders_test_*`.
Nó khởi chạy PHP và một Vite riêng, dừng đúng process nó tạo trong finally.
Không dùng `.env`/database/htdocs thật; không thêm HTTP auth bypass vào production.
Fixture session CLI của TASK 02 tạo cookie hợp lệ bằng common helpers.

Browser chỉ mock `auth/me.php` để khôi phục UI, vì endpoint thật chưa triển khai.
Mọi request `/api/orders/*.php` được chuyển tiếp nguyên request qua HTTP tới PHP
test, giữ cookie/body/query và trả response thật. Đây là kiểm thử UI → Orders
HTTP → PDO → MariaDB; không phải kiểm thử login thật hay cấu hình proxy triển khai.
Các assert dùng GET Orders thật để kiểm tra số đơn, tiền và loại khách trước/sau
validate, commit, update, cancel, delete. Không sửa response Orders để làm test pass.

## Kết quả nghiệm thu

- Build: PASS, 117 modules, không thay package/lockfile.
- API adapter: 5 kịch bản PASS (Node đếm 6 gồm test cha).
- Browser mock: 11 kịch bản PASS, 1 readiness StepBar BLOCKED/SKIP
  (Node đếm 12 PASS và 1 SKIP gồm test cha); 0 FAIL.
- Browser real Orders: 5 kịch bản PASS (Node đếm 6 gồm test cha), 0 FAIL.
- Desktop 1440, tablet 768, mobile 375/320: không tràn document; bảng cuộn trong
  table-wrap. Đã xem ảnh list/form mobile. Không có runtime/console error bất ngờ.
- Thử true shared ConfirmDialog/Pagination từ origin/main: PASS; Cancel không
  gọi delete và focus trả lại đúng nút mở dialog.

Các bài chính: lọc/status URL, totals lớn chính xác, paging/clear; cancel/confirm
delete; response cũ; create/edit ba bước; 422 giữ input, 500 không lộ nội bộ;
preselect sâu/khác owner, detail 404, 401; BigInt/giới hạn/ngày nhuận; responsive.
Real Orders đã chứng minh validate giữ count=6 và Lead, commit count=7/đã chuyển,
sửa giữ mã/tiền đúng, delete count trở lại 6 nhưng không đảo khách về Lead.

Phần Orders Frontend độc lập hoàn thành. **Nghiệm thu toàn hệ thống vẫn BLOCKED**
bởi Auth chưa triển khai và StepBar chưa hợp lệ/tích hợp. Cần nhóm trưởng/TV2 xử
lý component chung, rồi chạy lại readiness và luồng login thật. Không triển khai
Dashboard/Profile trong TASK 03.
