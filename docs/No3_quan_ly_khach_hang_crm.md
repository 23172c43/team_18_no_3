# No3 — Quản lý khách hàng (CRM)

> Đặc tả chức năng đề No3, sinh bởi `tools/no3_crm.py`. Đề cũ *Quản lý điểm* (môn học, giáo viên, sinh viên) trùng logic với No1, No2 nên đã đổi sang **CRM theo mô hình SaaS**. Mỗi mục `##` là một màn hình; tên màn hình có tiền tố **[Admin]** / **[User]** theo quyền được vào.
> Bản giao diện (màu sắc, bố cục màn hình): [No3_quan_ly_khach_hang_crm.html](No3_quan_ly_khach_hang_crm.html).

## folder

**QUẢN LÝ KHÁCH HÀNG (CRM)**

Đặc tả chức năng: giao diện, điều kiện kiểm tra, thao tác và ánh xạ dữ liệu.

**Mô hình SaaS:** một hệ thống dùng chung cho nhiều người bán hàng / doanh nghiệp nhỏ. Mỗi người **tự đăng ký tài khoản** (user), đăng nhập vào là có ngay “CRM của riêng mình”: tự tạo khách hàng, ghi nhận chăm sóc, tạo đơn hàng và xem báo cáo. Dữ liệu của user nào **chỉ user đó thấy** (phân tách dữ liệu theo `user_id`).

Hai loại tài khoản:

- **Admin** (bảng `admins`, tạo sẵn trong DB): chỉ **quản lý user** (khóa / mở khóa, xóa, reset mật khẩu). Admin không xem dữ liệu khách hàng / đơn hàng của user.
- **User** (bảng `users`): tự đăng ký + kích hoạt qua email; quản lý khách hàng, lịch sử chăm sóc, đơn hàng, import / export CSV, báo cáo biểu đồ; trang chủ có nhắc việc.

**Các khái niệm CRM dùng trong đề:**

| Khái niệm | Ý nghĩa trong đề |
|---|---|
| Lead (khách hàng tiềm năng) | Người / tổ chức đã có thông tin liên hệ nhưng **chưa mua** |
| Khách hàng (đã mua) | Đã có ít nhất 1 đơn hàng không bị hủy (hoặc user tự đánh dấu) |
| Chuyển đổi (conversion) | Lead → Khách hàng. Hệ thống tự chuyển khi tạo đơn đầu tiên không bị hủy, lưu thời điểm `converted_at` để báo cáo |
| Tỷ lệ chuyển đổi | Số lead chuyển thành khách hàng / số khách hàng tạo mới trong kỳ |
| Chăm sóc khách hàng | Mỗi lần gọi điện, gặp mặt, nhắn tin, email… được ghi lại (lịch sử chăm sóc) kèm **ngày hẹn chăm sóc tiếp** |
| Nhắc việc | Trang chủ liệt kê khách hàng đến hạn / quá hạn chăm sóc và đơn hàng còn nợ |
| Doanh thu | Tổng thành tiền các đơn **không bị hủy** (theo ngày đặt hàng) |
| Đã thu / Còn phải thu | Tổng số tiền khách đã thanh toán / phần còn lại (công nợ) |
| Giá trị đơn trung bình (AOV) | Doanh thu / số đơn không bị hủy |

Luồng nhập liệu nhiều bước: NHẬP THÔNG TIN → XÁC NHẬN THÔNG TIN → HOÀN TẤT. Thêm lịch sử chăm sóc: popup trên màn hình chi tiết khách hàng, không chuyển trang.

**Danh mục nội dung:**

- DB — Cấu trúc dữ liệu và các điểm cần xác nhận
- No1.Login + Home
- No2.[Admin] Quản lý user > tìm kiếm
- No3.[User] Đăng ký
- No4.[User] Kích hoạt email
- No5.[User] Hồ sơ
- No6.[User] Khách hàng > tìm kiếm
- No7.[User] Khách hàng > Đăng ký
- No8.[User] Khách hàng > Sửa
- No9.[User] Khách hàng > Chi tiết
- No10.[User] Khách hàng > Import CSV
- No11.[User] Đơn hàng > tìm kiếm
- No12.[User] Đơn hàng > Đăng ký
- No13.[User] Đơn hàng > Sửa
- No14.[User] Báo cáo
- BATCH — Xóa user chưa kích hoạt (cron)

## DB

### CẤU TRÚC DỮ LIỆU — QUẢN LÝ KHÁCH HÀNG (CRM)

#### admins

| STT | Tên trường | Kiểu dữ liệu | Mặc định | Khóa chính | Khóa duy nhất | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | id | int(10) | 1 | o |  | Tự động tăng |
| 2 | login_id | varchar(20) |  |  | o |  |
| 3 | password | varchar(64) |  |  |  |  |
| 4 | actived_flag | int(1) | 1 |  |  | 0: Chưa kích hoạt; 1: Đã kích hoạt |
| 5 | reset_password_token | varchar(100) |  |  |  |  |
| 6 | updated | datetime |  |  |  |  |
| 7 | created | datetime |  |  |  |  |

#### customers

| STT | Tên trường | Kiểu dữ liệu | Mặc định | Khóa chính | Khóa duy nhất | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | id | int(10) | 1 | o |  | Tự động tăng |
| 2 | user_id | int(10) |  |  |  | users.id — chủ sở hữu dữ liệu (SaaS); mọi truy vấn đều lọc theo cột này |
| 3 | code | varchar(20) |  |  |  | Mã khách hàng; UNIQUE (user_id, code) |
| 4 | name | varchar(100) |  |  |  | Tên khách hàng |
| 5 | customer_type | int(1) | 1 |  |  | 1: Lead (tiềm năng); 2: Khách hàng (đã mua) |
| 6 | email | varchar(100) |  |  |  | NULL được; không trùng trong cùng user_id |
| 7 | phone | varchar(11) |  |  |  | Chỉ chữ số; NULL được; không trùng trong cùng user_id |
| 8 | facebook_url | varchar(255) |  |  |  | Link trang Facebook |
| 9 | note | text |  |  |  | Ghi chú |
| 10 | next_contact_at | datetime |  |  |  | Ngày giờ hẹn chăm sóc tiếp (lấy từ lần chăm sóc mới nhất); NULL = không có hẹn |
| 11 | converted_at | datetime |  |  |  | Thời điểm Lead → Khách hàng (báo cáo chuyển đổi); NULL nếu còn là Lead |
| 12 | updated | datetime |  |  |  |  |
| 13 | created | datetime |  |  |  | Thời điểm tạo — dùng cho báo cáo khách hàng mới |

#### customer_activities

| STT | Tên trường | Kiểu dữ liệu | Mặc định | Khóa chính | Khóa duy nhất | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | id | int(10) | 1 | o |  | Tự động tăng |
| 2 | user_id | int(10) |  |  |  | users.id — chủ sở hữu dữ liệu (SaaS); mọi truy vấn đều lọc theo cột này |
| 3 | customer_id | int(10) |  |  |  | customers.id |
| 4 | activity_type | int(1) |  |  |  | 1: Gọi điện; 2: Gặp mặt; 3: Nhắn tin; 4: Email; 5: Khác |
| 5 | activity_at | datetime |  |  |  | Thời điểm chăm sóc |
| 6 | content | varchar(1000) |  |  |  | Nội dung / kết quả |
| 7 | next_contact_at | datetime |  |  |  | Hẹn chăm sóc tiếp (NULL được) |
| 8 | created | datetime |  |  |  |  |

#### orders

| STT | Tên trường | Kiểu dữ liệu | Mặc định | Khóa chính | Khóa duy nhất | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | id | int(10) | 1 | o |  | Tự động tăng |
| 2 | user_id | int(10) |  |  |  | users.id — chủ sở hữu dữ liệu (SaaS); mọi truy vấn đều lọc theo cột này |
| 3 | customer_id | int(10) |  |  |  | customers.id (cùng user_id) |
| 4 | order_code | varchar(20) |  |  |  | Mã đơn tự sinh DH + 6 chữ số; UNIQUE (user_id, order_code) |
| 5 | order_date | date |  |  |  | Ngày đặt hàng — dùng cho báo cáo doanh thu / số đơn |
| 6 | product_name | varchar(200) |  |  |  | Tên sản phẩm / dịch vụ (1 sản phẩm / đơn) |
| 7 | quantity | int(6) |  |  |  | Số lượng |
| 8 | unit_price | decimal(12,0) |  |  |  | Đơn giá (đồng) |
| 9 | total_amount | decimal(15,0) |  |  |  | Thành tiền = quantity × unit_price (server tính) |
| 10 | payment_status | int(1) | 1 |  |  | 1: Chưa thanh toán; 2: Thanh toán một phần; 3: Đã thanh toán; 4: Đã hủy |
| 11 | paid_amount | decimal(15,0) | 0 |  |  | Số tiền đã thanh toán |
| 12 | note | text |  |  |  |  |
| 13 | updated | datetime |  |  |  |  |
| 14 | created | datetime |  |  |  |  |

#### users

| STT | Tên trường | Kiểu dữ liệu | Mặc định | Khóa chính | Khóa duy nhất | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | id | int(10) | 1 | o |  | Tự động tăng |
| 2 | email | varchar(100) |  |  | o | Dùng để đăng nhập. User tự đăng ký: bắt buộc |
| 3 | password | varchar(255) |  |  |  | password_hash(); không lưu mật khẩu gốc |
| 4 | name | varchar(50) |  |  |  | Tên hiển thị |
| 5 | avatar | varchar(250) |  |  |  | Tên tệp ảnh trong web/avatar; rỗng = ảnh mặc định |
| 6 | status | int(1) | 0 |  |  | 0: Chưa kích hoạt; 1: Hoạt động; 2: Bị khóa |
| 7 | activation_token | varchar(64) |  |  |  | bin2hex(random_bytes(32)); rỗng sau khi kích hoạt |
| 8 | token_expired | datetime |  |  |  | Hạn link kích hoạt = thời điểm đăng ký + 24 giờ |
| 9 | last_login | datetime |  |  |  | Lần đăng nhập gần nhất |
| 10 | reset_requested | int(1) | 0 |  |  | 1: user đang yêu cầu cấp lại mật khẩu; 0: không có yêu cầu |
| 11 | reset_requested_at | datetime |  |  |  | Thời điểm yêu cầu cấp lại mật khẩu gần nhất |
| 12 | updated | datetime |  |  |  |  |
| 13 | created | datetime |  |  |  | Thời điểm đăng ký (batch dùng trường này) |

### ĐỐI CHIẾU NGHIỆP VỤ

Các quyết định thiết kế đã chọn cho đề quản lý khách hàng (CRM):

- **Đổi đề**: Bỏ toàn bộ môn học, giáo viên, sinh viên, điểm (trùng logic với No1, No2). Giữ nguyên phần tài khoản: đăng nhập gộp, quản lý user, đăng ký, kích hoạt email, hồ sơ, batch.
- **Phân tách dữ liệu (SaaS)**: Không có bảng công ty / tenant riêng: mỗi user là một “tenant”. customers, customer_activities, orders đều có user_id. Lấy user_id từ session, **không bao giờ** nhận user_id từ form / URL. Đọc / sửa / xóa theo ID luôn kèm `AND user_id = :uid` để chống IDOR (sửa ID trên URL để xem dữ liệu người khác).
- **Mã khách hàng / mã đơn**: Không trùng trong phạm vi 1 user (UNIQUE (user_id, code)), 2 user khác nhau có thể cùng mã KH00001. Sinh mã trong transaction để 2 request cùng lúc không ra trùng mã.
- **Một đơn một sản phẩm**: Đơn hàng chỉ có 1 sản phẩm / dịch vụ nhập tự do (không có bảng sản phẩm, không quản lý tồn kho).
- **Chuyển đổi lead**: Tự động khi tạo / sửa đơn hàng không bị hủy của một lead. User cũng có thể tự đổi phân loại ở màn hình Sửa khách hàng. Đơn bị hủy / bị xóa không làm khách hàng quay lại Lead.
- **Doanh thu**: Tính theo order_date, không tính đơn Đã hủy. Đã thu = SUM(paid_amount).
- **Hẹn chăm sóc**: customers.next_contact_at lưu hẹn của lần chăm sóc mới nhất (để lọc / nhắc việc nhanh, không phải tìm trong lịch sử). Thêm lần chăm sóc mới thì ghi đè hẹn cũ.
- **Admin**: Admin chỉ quản lý user, không có màn hình xem khách hàng / đơn hàng của user (bảo vệ dữ liệu khách hàng).
- **Biểu đồ**: Server chỉ trả số liệu JSON; trình duyệt vẽ bằng Chart.js. Tháng không có dữ liệu phải trả 0 (không bỏ tháng).
- **Admin / user**: admin dùng bảng admins, tạo sẵn bằng SQL, không có màn hình đăng ký. User thường tự đăng ký, lưu ở bảng users. Session tách riêng: $_SESSION['admin'] và $_SESSION['user']; trang của admin không nhận session user và ngược lại.
- **Kích hoạt email**: user tự đăng ký có status = 0, chỉ đăng nhập được sau khi bấm link trong email (token dùng 1 lần, hạn 24 giờ). Batch mỗi giờ xóa user status = 0 đăng ký quá 1 ngày.
- **Mật khẩu user**: password_hash() / password_verify(). Bảng admins giữ cơ chế cũ của đề.
- **Quên mật khẩu**: user chỉ gửi yêu cầu (bật cờ users.reset_requested), hệ thống KHÔNG tự gửi email. Gửi yêu cầu bao nhiêu lần cũng chỉ là 1 cờ. Admin bấm Reset mật khẩu ở màn hình quản lý user thì mới sinh mật khẩu ngẫu nhiên, gửi email cho user và tắt cờ (nút Reset biến mất).
- **Xem ảnh trong danh sách**: ở mọi bảng danh sách có ảnh (avatar, ảnh sản phẩm / thiết bị...), bấm vào ảnh thì mở popup xem ảnh cỡ lớn ngay trên màn hình (không chuyển trang); popup có nút Đóng / × để đóng, bấm ra ngoài cũng đóng.
- **Khóa tài khoản**: status = 2. Mỗi request của user đọc lại status từ DB, bị khóa thì hủy session ngay (không đợi đăng xuất).

## No1.Login + Home

### LOGIN + HOME

### ĐĂNG NHẬP

> **Màn hình mẫu:** Người dùng · Mật khẩu · Quên mật khẩu

#### 1) Đặc tả giao diện

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Người dùng | Ô nhập văn bản |  | Bắt buộc<br>Tối thiểu 4 ký tự<br>Kiểm tra tồn tại | "Hãy nhập login id"<br>"Hãy nhập login id tối thiểu 4 ký tự"<br>"login id và password không đúng" | User nhập email, admin nhập login_id. Xem mục Phân quyền khi đăng nhập. |
| 2 | Mật khẩu | Ô nhập mật khẩu |  | Bắt buộc<br>Tối thiểu 6 ký tự | "Hãy nhập password"<br>"Hãy nhập mật khẩu tối thiểu 6 ký tự" |  |

#### 2) Đặc tả thao tác

##### 2.1) Quên mật khẩu

Di chuyển tới khối QUÊN MẬT KHẨU (nhập email) ngay dưới TRANG CHỦ của màn hình này.

##### 2.2) Đăng nhập

Khi nhấn vào đăng nhập, sẽ tiến hành gửi biểu mẫu. Sau khi gửi biểu mẫu, PHP tiến hành validate theo rule validation ở phần "Đặc tả giao diện".

Trường hợp không có lỗi nào, thì di chuyển sang TRANG CHỦ (USER) hoặc TRANG CHỦ (ADMIN) theo quyền

Trường hợp có lỗi, thì hiển thị nội dung lỗi bên trên item có lỗi & hiển thị lại giá trị đã input

#### Phân quyền khi đăng nhập

Hệ thống có 2 loại tài khoản nhưng dùng **chung một màn hình ĐĂNG NHẬP** (màn hình này):

| Loại | Bảng | Nhập ở ô Người dùng | Sau khi đăng nhập |
|---|---|---|---|
| User | users | email | Lưu $_SESSION['user'] (id, email, name, avatar, role = 'user'); chuyển sang TRANG CHỦ (USER) |
| Admin | admins | login_id | Lưu $_SESSION['admin'] (id, login_id, role = 'admin'); chuyển sang TRANG CHỦ (ADMIN) |

Thứ tự kiểm tra khi nhấn Đăng nhập (sau khi validate bắt buộc / độ dài):

| Bước | Xử lý | Kết quả |
|---|---|---|
| 1 | **Luôn tìm trong bảng users trước**: SELECT … FROM users WHERE email = :login | Có bản ghi → sang bước 2. Không có → bước 3 |
| 2 | password_verify(mật khẩu, users.password); đúng thì kiểm tra users.status | status = 1: đăng nhập với **quyền user**. status = 0: “Tài khoản chưa được kích hoạt. Vui lòng kiểm tra email.” status = 2: “Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.” Sai mật khẩu: “Tài khoản hoặc mật khẩu không đúng.” (không thử tiếp bảng admins) |
| 3 | Tìm trong bảng admins: WHERE login_id = :login AND actived_flag = 1, rồi kiểm tra mật khẩu theo cơ chế của bảng admins | Đúng: đăng nhập với **quyền admin**. Sai / không có: “Tài khoản hoặc mật khẩu không đúng.” |

- Đăng nhập thành công: session_regenerate_id(true); với user thì UPDATE users.last_login.
- Mọi màn hình kiểm tra quyền **phía server** ở đầu trang: màn hình của admin chỉ nhận $_SESSION['admin'], màn hình của user chỉ nhận $_SESSION['user']. Sai quyền hoặc chưa đăng nhập: chuyển về màn hình ĐĂNG NHẬP. Không dựa vào việc ẩn menu ở giao diện.
- Với user, mỗi request đọc lại users.status; khác 1 thì hủy session và chuyển về ĐĂNG NHẬP.
- Không để lộ tài khoản thuộc bảng nào: thông báo sai luôn là “Tài khoản hoặc mật khẩu không đúng.”

> **Ghi chú:** Trong thực tế, người ta **không gộp** màn hình đăng nhập của user và admin làm một vì lý do bảo mật (trang quản trị thường tách URL riêng, giới hạn IP / VPN, bật xác thực 2 bước, không để lộ đường vào trang quản trị cho người dùng thường, và tránh việc dò tài khoản admin qua form đăng nhập công khai). Ở đề này gộp chung một màn hình đăng nhập **để luyện phần phân quyền** (kiểm tra bảng nào trước, lưu quyền vào session, chặn truy cập sai quyền).

### TRANG CHỦ (ADMIN)

> **Màn hình mẫu:** [Header phải: avatar tròn · admin001 ▾ → Logout] · Quản lý user · Tìm kiếm

#### 1) Đặc tả giao diện

Thông tin người đăng nhập nằm ở **góc phải header** của màn hình (không còn hiển thị trong thân trang):

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Diễn giải |
|---|---|---|---|---|
| 1 | Avatar | Hình ảnh tròn 32 × 32 px | Admin không có ảnh đại diện: luôn dùng icon mặc định | Chưa có ảnh: icon mặc định hình người màu xám mờ (kiểu Facebook) |
| 2 | Tên đăng nhập | Nút (mở menu con) | admins.login_id | Bấm vào tên: mở / đóng menu con; bấm ra ngoài thì đóng |
| 3 | Thời gian đăng nhập | Nhãn hiển thị (dòng đầu menu con) | Thời điểm đăng nhập thành công, định dạng Y-m-d H:i |  |
| 4 | Logout | Mục menu con |  | Xóa $_SESSION['admin'], chuyển về màn hình ĐĂNG NHẬP |

Menu con của admin chỉ có Logout (không có My Profile vì tài khoản admin được cấu hình trực tiếp trong DB).

#### 2) Đặc tả thao tác

Các link di chuyển đến các màn hình/chức năng tương ứng (Quản lý user).

Các màn hình nghiệp vụ yêu cầu người dùng đăng nhập trước khi truy cập.

Nếu truy cập trực tiếp URL khi chưa đăng nhập, chuyển về màn hình ĐĂNG NHẬP.

### TRANG CHỦ (USER)

> **Màn hình mẫu:** [Header phải: avatar tròn · user001 ▾ → My Profile / Logout] · Khách hàng · Đơn hàng · Báo cáo · Tài khoản

#### 1) Đặc tả giao diện

Bố cục giống TRANG CHỦ (ADMIN). Khác biệt:

| STT | Mục | TRANG CHỦ (ADMIN) | TRANG CHỦ (USER) |
|---|---|---|---|
| 1 | Tên login ở header | admins.login_id (vd admin001) | users.name (vd user001) |
| 2 | Avatar ở header | icon mặc định | web/avatar/{users.avatar}; rỗng thì icon mặc định |
| 3 | Menu con ở header | Chỉ có Logout | My Profile (chuyển sang màn hình User > Hồ sơ) và Logout |
| 4 | Menu Quản lý user | Có | **Không có** |

Menu của TRANG CHỦ (USER) chỉ gồm các màn hình user được phép vào: Khách hàng (tìm kiếm, thêm mới, import CSV), Đơn hàng (tìm kiếm, thêm mới), Báo cáo và Hồ sơ. Màn hình [Admin] Quản lý user không hiển thị và tự chặn quyền phía server.

**Nhắc việc** (dưới menu; chỉ dữ liệu của user đang đăng nhập; ngày “hôm nay” lấy theo giờ server, múi giờ Asia/Ho_Chi_Minh):

| STT | Khối | Nguồn dữ liệu / Điều kiện | Hiển thị |
|---|---|---|---|
| 1 | Dòng tóm tắt | Đếm từ 2 khối bên dưới | Số khách hàng cần chăm sóc (số quá hạn) · số đơn còn phải thu và tổng tiền còn phải thu |
| 2 | Khách hàng cần chăm sóc | customers WHERE user_id = :uid AND next_contact_at <= cuối ngày hôm nay; sắp next_contact_at tăng dần; tối đa 10 dòng | Mã, Tên (link Chi tiết khách hàng), Hẹn lúc, Hình thức lần chăm sóc trước, Tình trạng: “Quá hạn N ngày” (đỏ) nếu trước hôm nay, “Hôm nay” (cam) |
| 3 | Đơn hàng chưa thanh toán đủ | orders WHERE user_id = :uid AND payment_status IN (1, 2); sắp order_date tăng dần (đơn cũ nhất lên đầu); tối đa 10 dòng | Mã đơn (link Sửa đơn hàng), Khách hàng (link Chi tiết), Ngày đặt, Thành tiền, Còn phải thu = total_amount − paid_amount |
| 4 | Link xem tất cả | | Khối 2: sang Khách hàng > tìm kiếm với ô “Cần chăm sóc” được chọn. Khối 3: sang Đơn hàng > tìm kiếm với trạng thái Chưa thanh toán + Thanh toán một phần |

Không có dữ liệu: khối hiển thị “Không có khách hàng cần chăm sóc hôm nay.” / “Không có đơn hàng còn nợ.”

#### 2) Đặc tả thao tác

Các link di chuyển đến màn hình tương ứng. Logout: xóa $_SESSION['user'], chuyển về màn hình ĐĂNG NHẬP.

### QUÊN MẬT KHẨU (USER)

> **Màn hình mẫu:** Email · Gửi yêu cầu · Đăng nhập

#### 0) Trạng thái khởi tạo

Không cần đăng nhập. Hiển thị biểu mẫu trống.

Màn hình này KHÔNG gửi email. Chỉ ghi nhận yêu cầu để admin xử lý ở màn hình quản lý user (admin bấm Reset mật khẩu thì hệ thống mới sinh mật khẩu ngẫu nhiên và gửi email).

#### 1) Đặc tả giao diện

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Email | Ô nhập văn bản |  | Bắt buộc<br>Đúng định dạng email | "Hãy nhập email."<br>"Email không đúng định dạng." |  |

#### 2) Đặc tả thao tác

##### 2.1) Gửi yêu cầu

Validate phía PHP. Hợp lệ thì tìm users theo email:

| STT | Trường hợp | Xử lý |
|---|---|---|
| 1 | Có user, status = 1 | UPDATE users SET reset_requested = 1, reset_requested_at = NOW(). Đã có yêu cầu trước đó thì chỉ cập nhật thời điểm — vẫn là 1 yêu cầu |
| 2 | Không có user / chưa kích hoạt / bị khóa | Không xử lý gì |

Cả 2 trường hợp đều hiển thị cùng một thông báo: “Đã ghi nhận yêu cầu. Nếu email đã đăng ký, mật khẩu mới sẽ được gửi tới email sau khi quản trị viên xác nhận.” (không để lộ email có tồn tại hay không).

Chống gửi liên tục: cùng phiên gửi quá 5 lần trong 10 phút thì báo “Vui lòng thử lại sau.”


## No2.[Admin] Quản lý user > tìm kiếm

### QUẢN LÝ USER > TÌM KIẾM (ADMIN)

> **Màn hình mẫu:** Trạng thái · Từ khóa · Yêu cầu reset · Tìm kiếm

#### Số user tìm thấy: XXX

**Màn hình mẫu — bảng danh sách:**

| STT | Avatar | Email | Tên hiển thị | Trạng thái | Ngày đăng ký | Thao tác |
|---|---|---|---|---|---|---|
| 1 | (ảnh) | user01@example.com | Nguyễn Văn An | Chưa kích hoạt | 2026-11-25 08:00 | Xóa |
| 2 | (ảnh) | user02@example.com | Trần Văn Hoa | Chưa kích hoạt | 2026-11-25 09:07 | Xóa |
| 3 | (ảnh) | user03@example.com | Lê Văn Dung | Chưa kích hoạt | 2026-11-25 10:14 | Xóa |
| 4 | (ảnh) | user04@example.com | Phạm Thị Minh | Chưa kích hoạt | 2026-11-25 11:21 | Xóa |
| 5 | (ảnh) | user05@example.com | Hoàng Thị Hải | Bị khóa | 2026-11-05 12:28 | Mở khóa / Xóa |
| 6 | (ảnh) | user06@example.com | Vũ Thị Cường | Hoạt động | 2026-11-06 13:35 | Khóa / Xóa |
| 7 | (ảnh) | user07@example.com | Đặng Minh Lan | Hoạt động | 2026-11-07 14:42 | Reset mật khẩu / Khóa / Xóa |

#### 0) Trạng thái khởi tạo

Bắt buộc đăng nhập admin. Lấy tất cả users, sắp xếp created giảm dần; phân trang 10 / 20 dòng.

#### 1) Đặc tả giao diện

##### 1.1) Bộ lọc tìm kiếm

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Trạng thái | Danh sách chọn | {0: Chưa kích hoạt, 1: Hoạt động, 2: Bị khóa} |  |  | Bỏ trống = tất cả |
| 2 | Từ khóa | Ô nhập văn bản |  |  |  |  |
| 3 | Yêu cầu reset | Ô chọn | Không chọn |  |  | Chọn: chỉ lấy users có reset_requested = 1 |

##### 1.2) Kết quả tìm kiếm

Bấm vào ảnh trong danh sách: mở popup XEM ẢNH hiển thị ảnh cỡ lớn (ảnh gốc, không phải ảnh thu nhỏ) ngay trên màn hình; popup có nút Đóng và nút × ở góc phải, bấm ra ngoài popup cũng đóng.

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu |
|---|---|---|---|
| 1 | Số kết quả tìm kiếm | Nhãn hiển thị | Số bản ghi thỏa mãn điều kiện |
| 2 | Avatar | Hình ảnh | web/avatar/{users.avatar} |
| 3 | Email | Nhãn hiển thị | users.email |
| 4 | Tên hiển thị | Nhãn hiển thị | users.name |
| 5 | Trạng thái | Nhãn hiển thị | tên của users.status |
| 6 | Ngày đăng ký | Nhãn hiển thị | users.created, Y-m-d H:i |
| 7 | Reset mật khẩu | nút | Chỉ hiển thị khi users.reset_requested = 1 (user yêu cầu nhiều lần vẫn chỉ 1 nút) |
| 8 | Khóa / Mở khóa | nút | Hoạt động: Khóa; Bị khóa: Mở khóa; Chưa kích hoạt: không hiển thị |
| 9 | Xóa | nút |  |

#### 2) Đặc tả thao tác

##### 2.0) Tìm kiếm

| STT | biểu mẫu search | Kiểu so sánh | trường tương ứng trong DB |
|---|---|---|---|
| 1 | Trạng thái | chính xác ( = ) | users.status |
| 2 | Từ khóa | gần đúng ( LIKE %% ) | users.email hoặc users.name |
| 3 | Yêu cầu reset | chính xác ( = 1 ) khi được chọn | users.reset_requested |

##### 2.1) Khóa / Mở khóa

Khóa: hộp thoại “Bạn có chắc chắn muốn khóa tài khoản {email}?”; OK: UPDATE users.status = 2. User đang đăng nhập bị đăng xuất ở request kế tiếp và không đăng nhập lại được.

Mở khóa: hộp thoại “Mở khóa tài khoản {email}?”; OK: UPDATE users.status = 1.

Chỉ áp dụng cho user status 1 / 2; điều kiện UPDATE có kèm status hiện tại để tránh xử lý trùng.

##### 2.2) Xóa

Hộp thoại “Bạn có chắc chắn muốn xóa tài khoản {email}?”. Cancel: đóng hộp thoại. OK: kiểm tra ràng buộc bên dưới, xóa bản ghi users, xóa tệp avatar trong web/avatar, tải lại danh sách.

Không cho xóa user đã có dữ liệu khách hàng (customers.user_id): “User đã có dữ liệu khách hàng, không thể xóa. Hãy khóa tài khoản.” User chưa có dữ liệu: được xóa.

##### 2.4) Reset mật khẩu

Chỉ hiển thị với user có reset_requested = 1. Hộp thoại “Cấp lại mật khẩu cho {email}? Mật khẩu mới sẽ được gửi qua email.”. OK: xử lý theo bảng dưới; xong tải lại danh sách — nút Reset mật khẩu không còn hiển thị.

| Bước | Xử lý |
|---|---|
| 1 | Sinh mật khẩu ngẫu nhiên 10 ký tự gồm chữ hoa, chữ thường, số (dùng random_int(), không dùng rand()) |
| 2 | beginTransaction; UPDATE users SET password = password_hash(mật khẩu mới), reset_requested = 0 WHERE id = :id AND reset_requested = 1 (không cập nhật được dòng nào = đã có admin khác xử lý: báo và dừng) |
| 3 | Gửi email mật khẩu mới (app/common/mail.php) |
| 4 | Gửi thành công: commit, báo “Đã gửi mật khẩu mới tới {email}.”. Gửi lỗi: rollBack (giữ nguyên mật khẩu cũ và cờ yêu cầu), ghi error_log(), báo “Không gửi được email, vui lòng thử lại.” |

Email mật khẩu mới

| STT | Mục | Nội dung |
|---|---|---|
| 1 | Người nhận | users.email |
| 2 | Tiêu đề | [Quản lý khách hàng (CRM)] Mật khẩu mới của bạn |
| 3 | Nội dung | Xin chào {name},<br>Theo yêu cầu của bạn, quản trị viên đã cấp lại mật khẩu.<br>Mật khẩu mới: {mật khẩu mới}<br>Hãy đăng nhập và đổi mật khẩu ngay tại màn hình Hồ sơ.<br>Nếu bạn không yêu cầu, hãy liên hệ quản trị viên. |

Mật khẩu gốc chỉ nằm trong biến tạm để gửi email; không lưu DB, không ghi log, không hiển thị cho admin.


## No3.[User] Đăng ký

### USER > ĐĂNG KÝ TÀI KHOẢN

### 1) NHẬP THÔNG TIN

> **Màn hình mẫu:** Email · Mật khẩu · Nhập lại mật khẩu · Tên hiển thị · Avatar

#### 0) Trạng thái khởi tạo

Hiển thị biểu mẫu trống.

Không cần đăng nhập. User đang đăng nhập thì chuyển sang màn hình Hồ sơ.

#### 1) Đặc tả giao diện

##### 1.1) Các trường thông tin

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Email | Ô nhập văn bản |  | Bắt buộc<br>Tối đa 100 ký tự<br>Đúng định dạng email<br>Không trùng | Hãy nhập email.<br>Không nhập quá 100 ký tự.<br>Email không đúng định dạng.<br>Email đã được đăng ký. | Kiểm tra định dạng bằng filter_var(FILTER_VALIDATE_EMAIL). |
| 2 | Mật khẩu | Ô nhập mật khẩu |  | Bắt buộc<br>Từ 8 đến 32 ký tự<br>Có ít nhất 1 chữ và 1 số | Hãy nhập mật khẩu.<br>Mật khẩu từ 8 đến 32 ký tự.<br>Mật khẩu phải có cả chữ và số. |  |
| 3 | Nhập lại mật khẩu | Ô nhập mật khẩu |  | Bắt buộc<br>Giống Mật khẩu | Hãy nhập lại mật khẩu.<br>Mật khẩu nhập lại không khớp. | Không lưu vào DB. |
| 4 | Tên hiển thị | Ô nhập văn bản |  | Bắt buộc<br>Tối đa 50 ký tự | Hãy nhập tên hiển thị.<br>Không nhập quá 50 ký tự. |  |
| 5 | Avatar | Chọn tệp |  | Không bắt buộc<br>Định dạng jpg, jpeg, png, gif<br>Dung lượng tối đa 2MB | Avatar phải là ảnh jpg, jpeg, png hoặc gif.<br>Avatar không vượt quá 2MB. | Kiểm tra cả phần mở rộng và kiểu MIME thật. Lưu web/avatar với tên mới (uniqid()), DB chỉ lưu tên tệp. |

Trường hợp email đã tồn tại nhưng là tài khoản chưa kích hoạt và đã đăng ký quá 1 ngày (batch chưa kịp xóa): xóa bản ghi cũ (và tệp avatar cũ) rồi cho đăng ký lại, không báo trùng.

#### 2) Đặc tả thao tác

##### 2.1) Xác nhận

Khi nhấn Xác nhận, gửi biểu mẫu và kiểm tra dữ liệu phía server (PHP) theo các điều kiện trong phần Đặc tả giao diện.

Nếu dữ liệu không hợp lệ, hiển thị thông báo lỗi tại trường tương ứng và giữ lại giá trị đã nhập.

Nếu dữ liệu hợp lệ, chuyển sang bước XÁC NHẬN THÔNG TIN.

### 2) XÁC NHẬN THÔNG TIN

> **Màn hình mẫu:** Email · Mật khẩu · Nhập lại mật khẩu · Tên hiển thị · Avatar

#### 0) Trạng thái khởi tạo

Hiển thị các giá trị đã nhập ở bước NHẬP THÔNG TIN (chỉ đọc).

#### 1) Đặc tả giao diện

##### 1.1) Các trường thông tin

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu |
|---|---|---|---|
| 1 | Email | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 2 | Mật khẩu | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 3 | Nhập lại mật khẩu | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 4 | Tên hiển thị | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 5 | Avatar | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |

#### 2) Đặc tả thao tác

##### 2.1) Đăng ký

Thêm bản ghi mới (INSERT). Trước khi lưu, kiểm tra lại các điều kiện không trùng; khi lưu thành công, chuyển sang bước HOÀN TẤT.

Quy tắc thêm dữ liệu (INSERT)

| STT | Bảng | Trường | Giá trị lưu |
|---|---|---|---|
| 1 | users | email | giá trị của item "Email" |
| 2 | users | password | password_hash() của item "Mật khẩu" |
| 3 | users | name | giá trị của item "Tên hiển thị" |
| 4 | users | avatar | tên tệp mới trong web/avatar, hoặc rỗng nếu không chọn |
| 5 | users | status | 0 (chưa kích hoạt) |
| 6 | users | activation_token | bin2hex(random_bytes(32)) |
| 7 | users | token_expired | thời điểm hiện tại + 24 giờ |

Gửi email kích hoạt (sau khi INSERT thành công)

| STT | Mục | Nội dung |
|---|---|---|
| 1 | Người nhận | users.email vừa đăng ký |
| 2 | Tiêu đề | [Quản lý khách hàng (CRM)] Kích hoạt tài khoản |
| 3 | Nội dung | Xin chào {name},<br>Bạn vừa đăng ký tài khoản bằng email này. Bấm vào liên kết sau để kích hoạt (hiệu lực 24 giờ; quá hạn tài khoản sẽ bị xóa):<br>http://localhost/final-api/user/activate.php?token={activation_token}<br>Nếu bạn không đăng ký, hãy bỏ qua email này. |

Gửi email dùng hàm chung trong app/common/mail.php. Gửi thất bại: xóa bản ghi vừa INSERT, ghi error_log() và báo “Không gửi được email kích hoạt, vui lòng thử lại sau.” (không in lỗi chi tiết ra màn hình).

##### 2.2) Sửa lại

Quay lại bước NHẬP THÔNG TIN và giữ các giá trị đã nhập.

### 3) HOÀN TẤT

> **Màn hình mẫu:** Đăng ký thành công. Email kích hoạt đã được gửi tới {email}. Vui lòng bấm vào liên kết trong email trong vòng 24 giờ. · Đến trang đăng nhập


## No4.[User] Kích hoạt email

### USER > KÍCH HOẠT EMAIL

> **Màn hình mẫu:** Kích hoạt tài khoản thành công · Đăng nhập · Liên kết không hợp lệ · Liên kết đã hết hạn · Đăng ký lại

#### 0) Trạng thái khởi tạo

User mở link activate.php?token=... trong email. Lấy token từ $_GET['token'] và tìm users có activation_token = :token AND status = 0 (prepared statement). Không cần đăng nhập.

#### 1) Đặc tả giao diện

| STT | Trường hợp | Điều kiện | Hiển thị |
|---|---|---|---|
| 1 | Thành công | Tìm thấy bản ghi và token_expired ≥ thời điểm hiện tại | “Kích hoạt tài khoản thành công. Bạn có thể đăng nhập.” + link Đăng nhập |
| 2 | Không hợp lệ | Không có token, hoặc không tìm thấy (sai token / đã kích hoạt / đã bị batch xóa) | “Liên kết kích hoạt không hợp lệ hoặc đã được sử dụng.” |
| 3 | Hết hạn | Tìm thấy nhưng token_expired < thời điểm hiện tại | “Liên kết kích hoạt đã hết hạn. Vui lòng đăng ký lại.” + link Đăng ký |

#### 2) Đặc tả thao tác

##### 2.1) Kích hoạt (trường hợp 1)

Quy tắc cập nhật dữ liệu (UPDATE)

| STT | Bảng | Trường | Giá trị lưu |
|---|---|---|---|
| 1 | users | status | 1 |
| 2 | users | activation_token | "" (token chỉ dùng 1 lần) |
| 3 | users | token_expired | NULL |

##### 2.2) Hết hạn (trường hợp 3)

Không gửi lại link: tài khoản chưa kích hoạt quá 1 ngày sẽ bị batch xóa; user đăng ký lại bằng cùng email (xem No3 — trường hợp email cũ chưa kích hoạt quá 1 ngày).


## No5.[User] Hồ sơ

### USER > HỒ SƠ

### 1) THÔNG TIN TÀI KHOẢN

> **Màn hình mẫu:** Email · Tên hiển thị · Avatar · Cập nhật

#### 0) Trạng thái khởi tạo

Bắt buộc đăng nhập user. Hiển thị thông tin của chính user đang đăng nhập (lấy id từ session, không nhận id trên URL).

Mở từ mục My Profile trong menu con ở góc phải header (bấm vào tên user).

Thông tin người đăng nhập nằm ở **góc phải header** của màn hình (không còn hiển thị trong thân trang):

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Diễn giải |
|---|---|---|---|---|
| 1 | Avatar | Hình ảnh tròn 32 × 32 px | web/avatar/{users.avatar} | Chưa có ảnh: icon mặc định hình người màu xám mờ (kiểu Facebook) |
| 2 | Tên đăng nhập | Nút (mở menu con) | users.name | Bấm vào tên: mở / đóng menu con; bấm ra ngoài thì đóng |
| 3 | Thời gian đăng nhập | Nhãn hiển thị (dòng đầu menu con) | Thời điểm đăng nhập thành công, định dạng Y-m-d H:i |  |
| 4 | My Profile | Mục menu con |  | Chuyển sang màn hình Hồ sơ (màn hình này) |
| 5 | Logout | Mục menu con |  | Xóa $_SESSION['user'], chuyển về màn hình ĐĂNG NHẬP (No1) |

#### 1) Đặc tả giao diện

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Email | Nhãn hiển thị | users.email |  |  | Không cho đổi email |
| 2 | Tên hiển thị | Ô nhập văn bản | users.name | Bắt buộc<br>Tối đa 50 ký tự | Hãy nhập tên hiển thị.<br>Không nhập quá 50 ký tự. |  |
| 3 | Avatar | Chọn tệp | users.avatar (hiển thị ảnh hiện tại) | Không bắt buộc (bỏ trống = giữ ảnh cũ)<br>Định dạng jpg, jpeg, png, gif<br>Tối đa 2MB | Avatar phải là ảnh jpg, jpeg, png hoặc gif.<br>Avatar không vượt quá 2MB. |  |

#### 2) Đặc tả thao tác

##### 2.1) Cập nhật

Validate phía PHP. Hợp lệ: UPDATE users.name (và users.avatar nếu chọn ảnh mới, xóa tệp ảnh cũ), cập nhật lại $_SESSION['user'], hiển thị “Đã cập nhật hồ sơ.”

### 2) ĐỔI MẬT KHẨU

#### 1) Đặc tả giao diện

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Mật khẩu hiện tại | Ô nhập mật khẩu |  | Bắt buộc<br>Đúng mật khẩu hiện tại | "Hãy nhập mật khẩu hiện tại."<br>"Mật khẩu hiện tại không đúng." | password_verify() với users.password |
| 2 | Mật khẩu mới | Ô nhập mật khẩu |  | Bắt buộc<br>Từ 8 đến 32 ký tự<br>Có chữ và số<br>Khác mật khẩu hiện tại | "Hãy nhập mật khẩu mới."<br>"Mật khẩu từ 8 đến 32 ký tự."<br>"Mật khẩu phải có cả chữ và số."<br>"Mật khẩu mới phải khác mật khẩu hiện tại." |  |
| 3 | Nhập lại mật khẩu mới | Ô nhập mật khẩu |  | Bắt buộc<br>Giống Mật khẩu mới | "Hãy nhập lại mật khẩu mới."<br>"Mật khẩu nhập lại không khớp." |  |

#### 2) Đặc tả thao tác

##### 2.1) Đổi mật khẩu

Hợp lệ: UPDATE users.password = password_hash(mật khẩu mới), session_regenerate_id(true), hiển thị “Đã đổi mật khẩu.”


## No6.[User] Khách hàng > tìm kiếm

### KHÁCH HÀNG > TÌM KIẾM

> **Màn hình mẫu:** Từ khóa · Phân loại · Ngày tạo từ · Ngày tạo đến · Cần chăm sóc

#### Số khách hàng tìm thấy: XXX

**Màn hình mẫu — bảng danh sách:**

| STT | Mã | Tên khách hàng | Phân loại | Email | Số điện thoại | Facebook | Số đơn | Doanh thu | Hẹn chăm sóc | Thao tác |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | KH00093 | <a href="#@khct">Nguyễn Văn An</a> | <span class="tg lead">Lead</span> | kh93@gmail.com | 0913082145 | <a href="#" title="https://facebook.com/kh.093">Mở ↗</a> | 0 | — | 2026-12-20 |  |
| 2 | KH00092 | <a href="#@khct">Trần Văn Hoa</a> | <span class="tg kh">Khách hàng</span> | kh92@gmail.com | 0913074226 | — | 2 | 15.600.000 đ | <span class="tg qh">2026-11-21</span> |  |
| 3 | KH00091 | <a href="#@khct">Lê Văn Dung</a> | <span class="tg kh">Khách hàng</span> | — | 0913066307 | <a href="#" title="https://facebook.com/kh.091">Mở ↗</a> | 3 | 11.100.000 đ | — |  |
| 4 | KH00090 | <a href="#@khct">Phạm Thị Minh</a> | <span class="tg lead">Lead</span> | kh90@gmail.com | — | — | 0 | — | <span class="tg qh">2026-11-23</span> |  |

#### 0) Trạng thái khởi tạo

**Quyền: chỉ user.** Kiểm tra $_SESSION['user'] và users.status = 1 ở đầu trang / API (phía server); admin hoặc chưa đăng nhập thì chuyển về màn hình ĐĂNG NHẬP (API trả lỗi 403). **Dữ liệu riêng từng user (SaaS):** mọi câu truy vấn customers / customer_activities / orders đều có điều kiện `user_id = :uid` (lấy từ session, không lấy từ form / URL); ID trên URL hoặc trong form không thuộc user đang đăng nhập thì xử lý như **không tồn tại**.

Lấy các bản ghi customers của user đang đăng nhập (kèm số đơn, doanh thu bằng LEFT JOIN orders … GROUP BY) và hiển thị theo đặc tả kết quả tìm kiếm. Sắp xếp giảm dần theo ID bản ghi.

Có phân trang: mặc định 10 dòng / trang, cho chọn 10 hoặc 20 dòng / trang.

#### 1) Đặc tả giao diện

##### 1.1) Bộ lọc tìm kiếm

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi |
|---|---|---|---|---|---|
| 1 | Từ khóa | Ô nhập văn bản |  |  |  |
| 2 | Phân loại | Ô chọn (chọn nhiều) | Không chọn = tất cả |  |  |
| 3 | Ngày tạo từ | Ô chọn ngày |  |  |  |
| 4 | Ngày tạo đến | Ô chọn ngày |  |  |  |
| 5 | Cần chăm sóc | Ô chọn (chọn nhiều) | Không chọn |  |  |

Ngày tạo từ phải nhỏ hơn hoặc bằng Ngày tạo đến: “Ngày tạo từ phải trước hoặc bằng Ngày tạo đến.”

##### 1.2) Kết quả tìm kiếm

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Diễn giải |
|---|---|---|---|---|
| 1 | Số kết quả tìm kiếm | Nhãn hiển thị | Số bản ghi thỏa mãn điều kiện tìm kiếm |  |
| 2 | STT | Nhãn hiển thị | Số thứ tự tăng dần của bản ghi |  |
| 3 | Mã | Nhãn hiển thị | customers.code |  |
| 4 | Tên khách hàng | Nhãn hiển thị | customers.name — link sang màn hình Chi tiết khách hàng |  |
| 5 | Phân loại | Nhãn hiển thị | nhãn màu: Lead (cam) / Khách hàng (xanh lá) theo customers.customer_type |  |
| 6 | Email | Nhãn hiển thị | customers.email; rỗng hiển thị “—” |  |
| 7 | Số điện thoại | Nhãn hiển thị | customers.phone; rỗng hiển thị “—” |  |
| 8 | Facebook | Nhãn hiển thị | customers.facebook_url (link, mở tab mới); rỗng hiển thị “—” |  |
| 9 | Số đơn | Nhãn hiển thị | COUNT orders của khách hàng có payment_status khác 4 (Đã hủy) |  |
| 10 | Doanh thu | Nhãn hiển thị | SUM(orders.total_amount) của khách hàng, không tính đơn Đã hủy; 0 hiển thị “—” |  |
| 11 | Hẹn chăm sóc | Nhãn hiển thị | ngày của customers.next_contact_at; đến hạn / quá hạn (≤ hôm nay) hiển thị nhãn đỏ |  |
| 12 | Xóa | nút |  | Thực hiện chức năng xóa |
| 13 | Sửa | nút |  | Thực hiện chức năng edit |

#### 2) Đặc tả thao tác

##### 2.0) Tìm kiếm

Khi nhấn Tìm kiếm, gửi bộ lọc và truy vấn bảng customers cùng các bảng liên quan theo điều kiện bên dưới. Trường bỏ trống thì không lọc theo trường đó.

| STT | biểu mẫu search | Kiểu so sánh | trường tương ứng trong DB |
|---|---|---|---|
| 1 | (luôn có) | chính xác ( = ) | customers.user_id = id user đang đăng nhập |
| 2 | Từ khóa | gần đúng ( LIKE %% ) | customers.code, name, email hoặc phone |
| 3 | Phân loại | IN (các ô được chọn) | customers.customer_type (Lead = 1, Khách hàng = 2) |
| 4 | Ngày tạo từ | lớn hơn hoặc bằng ( >= ) | customers.created (từ 00:00:00) |
| 5 | Ngày tạo đến | nhỏ hơn hoặc bằng ( <= ) | customers.created (đến 23:59:59) |
| 6 | Cần chăm sóc | nhỏ hơn hoặc bằng ( <= ) khi được chọn | customers.next_contact_at <= cuối ngày hôm nay |

##### 2.1) Xóa

Khi nhấn Xóa, hiển thị hộp thoại: “Bạn có chắc chắn muốn xóa khách hàng {thông tin bản ghi được chọn}?”

Nếu nhấn Cancel: sẽ đóng hộp thoại và ko xử lý gì

Nếu chọn OK, xóa bản ghi được chọn trong DB và tải lại danh sách.

Không cho xóa khách hàng đã có đơn hàng (kể cả đơn Đã hủy): hiển thị “Khách hàng đã có đơn hàng, không thể xóa.”

Khi xóa khách hàng, xóa luôn các bản ghi customer_activities của khách hàng đó (trong cùng transaction).

Câu DELETE luôn kèm điều kiện user_id = :uid (không xóa được khách hàng của user khác dù sửa ID trên request).

##### 2.2) Sửa

Khi nhấn Sửa, chuyển sang màn hình sửa khách hàng. Truyền ID bản ghi được chọn trên URL để tải đúng dữ liệu.


##### 2.3) Xem chi tiết

Bấm tên khách hàng: chuyển sang màn hình Chi tiết khách hàng (ID trên URL).

##### 2.4) Thêm mới / Import CSV

Chuyển sang màn hình Khách hàng > Đăng ký / Khách hàng > Import CSV.

##### 2.5) Export CSV

Gửi bộ lọc đang nhập tới customer_csv.php (chỉ user, chỉ dữ liệu của user). Xuất **tất cả** khách hàng thỏa điều kiện (không chỉ trang đang xem), sắp xếp giống danh sách. Tệp xuất ra dùng lại được để Import.

| STT | Mục | Quy định |
|---|---|---|
| 1 | Tên tệp | customers_YYYYmmdd_His.csv |
| 2 | HTTP header | Content-Type: text/csv; charset=UTF-8 · Content-Disposition: attachment; filename="…" |
| 3 | Mã hóa | UTF-8 có BOM (\xEF\xBB\xBF ở đầu tệp) để Excel hiển thị đúng tiếng Việt |
| 4 | Cách ghi | fputcsv() ra php://output, dấu phân cách dấu phẩy; không tự ghép chuỗi |
| 5 | Cột | code, name, type (lead / customer), email, phone, facebook, note, order_count, revenue, next_contact_at, created — 7 cột đầu giống tệp mẫu Import |
| 6 | Chống CSV injection | Ô bắt đầu bằng = + - @ thì thêm dấu ' ở đầu (tên, ghi chú do người dùng nhập tự do) |
| 7 | Không có dữ liệu | Vẫn xuất tệp chỉ có dòng tiêu đề |


## No7.[User] Khách hàng > Đăng ký

### KHÁCH HÀNG > ĐĂNG KÝ

### 1) NHẬP THÔNG TIN

> **Màn hình mẫu:** Mã khách hàng · Tên khách hàng · Phân loại · Email · Số điện thoại · Facebook · Ghi chú

#### 0) Trạng thái khởi tạo

Hiển thị biểu mẫu trống.

**Quyền: chỉ user.** Kiểm tra $_SESSION['user'] và users.status = 1 ở đầu trang / API (phía server); admin hoặc chưa đăng nhập thì chuyển về màn hình ĐĂNG NHẬP (API trả lỗi 403). **Dữ liệu riêng từng user (SaaS):** mọi câu truy vấn customers / customer_activities / orders đều có điều kiện `user_id = :uid` (lấy từ session, không lấy từ form / URL); ID trên URL hoặc trong form không thuộc user đang đăng nhập thì xử lý như **không tồn tại**.

Các giá trị của phân loại: {1: Khách hàng tiềm năng (Lead), 2: Khách hàng (đã mua)}.

#### 1) Đặc tả giao diện

##### 1.1) Các trường thông tin

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Mã khách hàng | Ô nhập văn bản |  | Không bắt buộc khi thêm (bắt buộc khi sửa)<br>Tối đa 20 ký tự<br>Chỉ gồm chữ in hoa, số, dấu gạch ngang<br>Không trùng trong các khách hàng của user | Hãy nhập mã khách hàng.<br>Không nhập quá 20 ký tự.<br>Mã chỉ gồm chữ in hoa, số và dấu gạch ngang.<br>Mã khách hàng đã tồn tại. | Thêm mới mà để trống: hệ thống tự sinh KH + 5 chữ số = số lớn nhất trong các mã KHxxxxx của user + 1. Kiểm tra trùng trong phạm vi user_id của user đang đăng nhập (user khác có cùng mã vẫn hợp lệ). |
| 2 | Tên khách hàng | Ô nhập văn bản |  | Bắt buộc<br>Tối đa 100 ký tự | Hãy nhập tên khách hàng.<br>Không nhập quá 100 ký tự. | Cá nhân hoặc tổ chức. |
| 3 | Phân loại | Nút chọn một | Mặc định: Khách hàng tiềm năng (Lead) | Bắt buộc | Hãy chọn phân loại. | 1: Lead — chưa mua, đang tìm hiểu; 2: Khách hàng — đã mua. Lead tự chuyển thành Khách hàng khi có đơn hàng đầu tiên không bị hủy (xem Đơn hàng > Đăng ký). |
| 4 | Email | Ô nhập văn bản |  | Không bắt buộc<br>Đúng định dạng email<br>Tối đa 100 ký tự<br>Không trùng trong các khách hàng của user | Email không đúng định dạng.<br>Không nhập quá 100 ký tự.<br>Email đã có ở khách hàng {mã – tên}. | Kiểm tra bằng filter_var(…, FILTER_VALIDATE_EMAIL); lưu chữ thường. |
| 5 | Số điện thoại | Ô nhập văn bản |  | Không bắt buộc<br>10–11 chữ số, bắt đầu bằng 0<br>Không trùng trong các khách hàng của user | Số điện thoại phải gồm 10–11 chữ số và bắt đầu bằng 0.<br>Số điện thoại đã có ở khách hàng {mã – tên}. | Cho phép nhập dấu cách, dấu chấm, dấu gạch ngang; bỏ các ký tự đó rồi mới kiểm tra và lưu (chỉ lưu chữ số). |
| 6 | Facebook | Ô nhập văn bản |  | Không bắt buộc<br>Tối đa 255 ký tự<br>Bắt đầu bằng https://facebook.com/, https://www.facebook.com/ hoặc https://fb.com/ | Không nhập quá 255 ký tự.<br>Link Facebook không hợp lệ. | Danh sách hiển thị thành link mở tab mới (target="_blank" rel="noopener"). |
| 7 | Ghi chú | Ô nhập nhiều dòng |  | Không bắt buộc<br>Tối đa 1000 ký tự | Không nhập quá 1000 ký tự. |  |

##### 1.2) Kiểm tra liên quan nhiều trường

Chỉ kiểm tra khi các trường ở 1.1 đã hợp lệ; lỗi hiển thị phía trên biểu mẫu.

| STT | Điều kiện kiểm tra | Thông báo lỗi |
|---|---|---|
| 1 | Nhập ít nhất một trong: Email, Số điện thoại, Facebook | Hãy nhập ít nhất một thông tin liên hệ (email, số điện thoại hoặc Facebook). |

#### 2) Đặc tả thao tác

##### 2.1) Xác nhận

Khi nhấn Xác nhận, gửi biểu mẫu và kiểm tra dữ liệu phía server (PHP) theo các điều kiện trong phần Đặc tả giao diện.

Nếu dữ liệu không hợp lệ, hiển thị thông báo lỗi tại trường tương ứng và giữ lại giá trị đã nhập.

Nếu dữ liệu hợp lệ, chuyển sang bước XÁC NHẬN THÔNG TIN.

### 2) XÁC NHẬN THÔNG TIN

> **Màn hình mẫu:** Mã khách hàng · Tên khách hàng · Phân loại · Email · Số điện thoại · Facebook · Ghi chú

#### 0) Trạng thái khởi tạo

Hiển thị các giá trị đã nhập ở bước NHẬP THÔNG TIN (chỉ đọc).

#### 1) Đặc tả giao diện

##### 1.1) Các trường thông tin

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu |
|---|---|---|---|
| 1 | Mã khách hàng | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 2 | Tên khách hàng | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 3 | Phân loại | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 4 | Email | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 5 | Số điện thoại | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 6 | Facebook | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 7 | Ghi chú | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |

#### 2) Đặc tả thao tác

##### 2.1) Đăng ký

Thêm bản ghi mới (INSERT). Trước khi lưu, kiểm tra lại các điều kiện không trùng; khi lưu thành công, chuyển sang bước HOÀN TẤT.

Quy tắc thêm dữ liệu (INSERT)

| STT | Bảng | Trường | Giá trị lưu |
|---|---|---|---|
| 1 | customers | user_id | id user đang đăng nhập ($_SESSION['user']['id']) |
| 2 | customers | code | giá trị của item "Mã khách hàng"; để trống thì mã tự sinh |
| 3 | customers | name | giá trị của item "Tên khách hàng" |
| 4 | customers | customer_type | 1 hoặc 2 theo item "Phân loại" |
| 5 | customers | email / phone / facebook_url | giá trị đã chuẩn hóa; rỗng lưu NULL |
| 6 | customers | note | giá trị của item "Ghi chú" |
| 7 | customers | converted_at | Thêm mới với phân loại Khách hàng: thời điểm hiện tại. Sửa từ Lead sang Khách hàng: thời điểm hiện tại (nếu đang NULL). Lead: NULL |

##### 2.2) Sửa lại

Quay lại bước NHẬP THÔNG TIN và giữ các giá trị đã nhập.

### 3) HOÀN TẤT

> **Màn hình mẫu:** Bạn đã đăng ký thành công khách hàng. · Trở về trang chủ


## No8.[User] Khách hàng > Sửa

### KHÁCH HÀNG > SỬA

### 1) NHẬP THÔNG TIN

> **Màn hình mẫu:** Mã khách hàng · Tên khách hàng · Phân loại · Email · Số điện thoại · Facebook · Ghi chú

#### 0) Trạng thái khởi tạo

Hiển thị biểu mẫu với các giá trị tương ứng trong DB của bản ghi được chọn (ID truyền trên URL). Nếu ID không tồn tại, quay về màn hình tìm kiếm.

**Quyền: chỉ user.** Kiểm tra $_SESSION['user'] và users.status = 1 ở đầu trang / API (phía server); admin hoặc chưa đăng nhập thì chuyển về màn hình ĐĂNG NHẬP (API trả lỗi 403). **Dữ liệu riêng từng user (SaaS):** mọi câu truy vấn customers / customer_activities / orders đều có điều kiện `user_id = :uid` (lấy từ session, không lấy từ form / URL); ID trên URL hoặc trong form không thuộc user đang đăng nhập thì xử lý như **không tồn tại**.

Các giá trị của phân loại: {1: Khách hàng tiềm năng (Lead), 2: Khách hàng (đã mua)}.

#### 1) Đặc tả giao diện

##### 1.1) Các trường thông tin

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Mã khách hàng | Ô nhập văn bản | customers.code | Không bắt buộc khi thêm (bắt buộc khi sửa)<br>Tối đa 20 ký tự<br>Chỉ gồm chữ in hoa, số, dấu gạch ngang<br>Không trùng trong các khách hàng của user | Hãy nhập mã khách hàng.<br>Không nhập quá 20 ký tự.<br>Mã chỉ gồm chữ in hoa, số và dấu gạch ngang.<br>Mã khách hàng đã tồn tại. | Thêm mới mà để trống: hệ thống tự sinh KH + 5 chữ số = số lớn nhất trong các mã KHxxxxx của user + 1. Kiểm tra trùng trong phạm vi user_id của user đang đăng nhập (user khác có cùng mã vẫn hợp lệ). |
| 2 | Tên khách hàng | Ô nhập văn bản | customers.name | Bắt buộc<br>Tối đa 100 ký tự | Hãy nhập tên khách hàng.<br>Không nhập quá 100 ký tự. | Cá nhân hoặc tổ chức. |
| 3 | Phân loại | Nút chọn một | customers.customer_type | Bắt buộc | Hãy chọn phân loại. | 1: Lead — chưa mua, đang tìm hiểu; 2: Khách hàng — đã mua. Lead tự chuyển thành Khách hàng khi có đơn hàng đầu tiên không bị hủy (xem Đơn hàng > Đăng ký). |
| 4 | Email | Ô nhập văn bản | customers.email | Không bắt buộc<br>Đúng định dạng email<br>Tối đa 100 ký tự<br>Không trùng trong các khách hàng của user | Email không đúng định dạng.<br>Không nhập quá 100 ký tự.<br>Email đã có ở khách hàng {mã – tên}. | Kiểm tra bằng filter_var(…, FILTER_VALIDATE_EMAIL); lưu chữ thường. |
| 5 | Số điện thoại | Ô nhập văn bản | customers.phone | Không bắt buộc<br>10–11 chữ số, bắt đầu bằng 0<br>Không trùng trong các khách hàng của user | Số điện thoại phải gồm 10–11 chữ số và bắt đầu bằng 0.<br>Số điện thoại đã có ở khách hàng {mã – tên}. | Cho phép nhập dấu cách, dấu chấm, dấu gạch ngang; bỏ các ký tự đó rồi mới kiểm tra và lưu (chỉ lưu chữ số). |
| 6 | Facebook | Ô nhập văn bản | customers.facebook_url | Không bắt buộc<br>Tối đa 255 ký tự<br>Bắt đầu bằng https://facebook.com/, https://www.facebook.com/ hoặc https://fb.com/ | Không nhập quá 255 ký tự.<br>Link Facebook không hợp lệ. | Danh sách hiển thị thành link mở tab mới (target="_blank" rel="noopener"). |
| 7 | Ghi chú | Ô nhập nhiều dòng | customers.note | Không bắt buộc<br>Tối đa 1000 ký tự | Không nhập quá 1000 ký tự. |  |

##### 1.2) Kiểm tra liên quan nhiều trường

Chỉ kiểm tra khi các trường ở 1.1 đã hợp lệ; lỗi hiển thị phía trên biểu mẫu.

| STT | Điều kiện kiểm tra | Thông báo lỗi |
|---|---|---|
| 1 | Nhập ít nhất một trong: Email, Số điện thoại, Facebook | Hãy nhập ít nhất một thông tin liên hệ (email, số điện thoại hoặc Facebook). |

#### 2) Đặc tả thao tác

##### 2.1) Xác nhận

Khi nhấn Xác nhận, gửi biểu mẫu và kiểm tra dữ liệu phía server (PHP) theo các điều kiện trong phần Đặc tả giao diện.

Nếu dữ liệu không hợp lệ, hiển thị thông báo lỗi tại trường tương ứng và giữ lại giá trị đã nhập.

Nếu dữ liệu hợp lệ, chuyển sang bước XÁC NHẬN THÔNG TIN.

### 2) XÁC NHẬN THÔNG TIN

> **Màn hình mẫu:** Mã khách hàng · Tên khách hàng · Phân loại · Email · Số điện thoại · Facebook · Ghi chú

#### 0) Trạng thái khởi tạo

Hiển thị các giá trị đã nhập ở bước NHẬP THÔNG TIN (chỉ đọc).

#### 1) Đặc tả giao diện

##### 1.1) Các trường thông tin

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu |
|---|---|---|---|
| 1 | Mã khách hàng | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 2 | Tên khách hàng | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 3 | Phân loại | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 4 | Email | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 5 | Số điện thoại | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 6 | Facebook | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 7 | Ghi chú | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |

#### 2) Đặc tả thao tác

##### 2.1) Cập nhật

Cập nhật bản ghi được chọn (UPDATE). Trước khi lưu, kiểm tra lại các điều kiện không trùng; khi lưu thành công, chuyển sang bước HOÀN TẤT.

Quy tắc cập nhật dữ liệu (UPDATE)

| STT | Bảng | Trường | Giá trị lưu |
|---|---|---|---|
| 1 | customers | user_id | id user đang đăng nhập ($_SESSION['user']['id']) |
| 2 | customers | code | giá trị của item "Mã khách hàng"; để trống thì mã tự sinh |
| 3 | customers | name | giá trị của item "Tên khách hàng" |
| 4 | customers | customer_type | 1 hoặc 2 theo item "Phân loại" |
| 5 | customers | email / phone / facebook_url | giá trị đã chuẩn hóa; rỗng lưu NULL |
| 6 | customers | note | giá trị của item "Ghi chú" |
| 7 | customers | converted_at | Thêm mới với phân loại Khách hàng: thời điểm hiện tại. Sửa từ Lead sang Khách hàng: thời điểm hiện tại (nếu đang NULL). Lead: NULL |

##### 2.2) Sửa lại

Quay lại bước NHẬP THÔNG TIN và giữ các giá trị đã nhập.

### 3) HOÀN TẤT

> **Màn hình mẫu:** Bạn đã cập nhật thành công khách hàng. · Trở về trang chủ


## No9.[User] Khách hàng > Chi tiết

### KHÁCH HÀNG > CHI TIẾT

> **Màn hình mẫu:** Thông tin khách hàng · Sửa · Tạo đơn hàng · [Thẻ số liệu: Số đơn · Doanh thu · Đã thu · Còn phải thu · Lần chăm sóc gần nhất · Hẹn tiếp theo] · Lịch sử chăm sóc (+ Thêm chăm sóc → popup) · Đơn hàng của khách hàng

#### 0) Trạng thái khởi tạo

**Quyền: chỉ user.** Kiểm tra $_SESSION['user'] và users.status = 1 ở đầu trang / API (phía server); admin hoặc chưa đăng nhập thì chuyển về màn hình ĐĂNG NHẬP (API trả lỗi 403). **Dữ liệu riêng từng user (SaaS):** mọi câu truy vấn customers / customer_activities / orders đều có điều kiện `user_id = :uid` (lấy từ session, không lấy từ form / URL); ID trên URL hoặc trong form không thuộc user đang đăng nhập thì xử lý như **không tồn tại**.

Lấy customers WHERE id = :id AND user_id = :uid (ID trên URL). Không có bản ghi (không tồn tại hoặc của user khác): quay về Khách hàng > tìm kiếm với thông báo “Không tìm thấy khách hàng.”

#### 1) Đặc tả giao diện

##### 1.1) Thông tin khách hàng (chỉ đọc)

| STT | Tên trường | Nguồn dữ liệu |
|---|---|---|
| 1 | Mã | customers.code |
| 2 | Tên khách hàng | customers.name |
| 3 | Phân loại | nhãn Lead / Khách hàng; Khách hàng có thêm “(chuyển đổi ngày {converted_at})” nếu có |
| 4 | Email | customers.email (link mailto:) |
| 5 | Số điện thoại | customers.phone (link tel:) |
| 6 | Facebook | customers.facebook_url (link, mở tab mới) |
| 7 | Ghi chú | customers.note (giữ xuống dòng) |
| 8 | Ngày tạo | customers.created (Y-m-d H:i) |

##### 1.2) Thẻ số liệu

| STT | Thẻ | Cách tính |
|---|---|---|
| 1 | Số đơn | COUNT orders của khách hàng, payment_status ≠ 4 |
| 2 | Doanh thu | SUM(total_amount) các đơn payment_status ≠ 4 |
| 3 | Đã thu | SUM(paid_amount) |
| 4 | Còn phải thu | Doanh thu − Đã thu |
| 5 | Lần chăm sóc gần nhất | MAX(customer_activities.activity_at); chưa có hiển thị “Chưa chăm sóc” |
| 6 | Hẹn tiếp theo | customers.next_contact_at; đến hạn / quá hạn hiển thị chữ đỏ |

##### 1.3) Lịch sử chăm sóc

Bảng customer_activities của khách hàng (và user_id = :uid), sắp activity_at giảm dần, hiển thị tất cả (không phân trang). Cột: Thời gian, Hình thức, Nội dung, Hẹn tiếp theo, Thao tác (Xóa). Chưa có: “Chưa có lịch sử chăm sóc.”

##### 1.4) Popup THÊM CHĂM SÓC

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Hình thức | Danh sách chọn | {1: Gọi điện, 2: Gặp mặt, 3: Nhắn tin, 4: Email, 5: Khác} | Bắt buộc | Hãy chọn hình thức. |  |
| 2 | Thời gian | Ô chọn ngày giờ | Mặc định: thời điểm hiện tại | Bắt buộc<br>Đúng định dạng<br>Không sau thời điểm hiện tại | Hãy nhập thời gian.<br>Thời gian không hợp lệ.<br>Thời gian chăm sóc không được ở tương lai. |  |
| 3 | Nội dung | Ô nhập nhiều dòng |  | Bắt buộc<br>Tối đa 1000 ký tự | Hãy nhập nội dung.<br>Không nhập quá 1000 ký tự. |  |
| 4 | Hẹn chăm sóc tiếp | Ô chọn ngày giờ | Trống | Không bắt buộc<br>Sau Thời gian ở trên | Ngày hẹn phải sau thời gian chăm sóc. |  |

##### 1.5) Đơn hàng của khách hàng

Bảng orders của khách hàng, sắp order_date giảm dần. Cột: Mã đơn (link Sửa đơn hàng), Ngày đặt, Sản phẩm, SL, Thành tiền, Đã thanh toán, Trạng thái.

#### 2) Đặc tả thao tác

##### 2.1) Sửa

Chuyển sang Khách hàng > Sửa (ID trên URL).

##### 2.2) Tạo đơn hàng

Chuyển sang Đơn hàng > Đăng ký, chọn sẵn khách hàng này (customer_id trên URL).

##### 2.3) Thêm chăm sóc (popup)

Bấm “+ Thêm chăm sóc”: mở popup (form trống, Thời gian = hiện tại). Bấm Lưu: gửi fetch POST customer_activity.php (JSON). Server kiểm tra quyền, khách hàng thuộc user, validate theo 1.4; lỗi thì trả `{success: false, errors: {...}}` và popup hiển thị lỗi dưới từng ô, không đóng.

Hợp lệ: trong 1 transaction INSERT customer_activities (user_id, customer_id, activity_type, activity_at, content, next_contact_at) và UPDATE customers.next_contact_at = hẹn vừa nhập (NULL nếu bỏ trống) — chỉ khi activity_at là lần chăm sóc mới nhất. Thành công: đóng popup, thêm dòng mới vào đầu bảng lịch sử, cập nhật thẻ “Lần chăm sóc gần nhất” / “Hẹn tiếp theo” (không tải lại trang).

Hủy / × / bấm ra nền mờ: đóng popup, không lưu.

##### 2.4) Xóa lịch sử chăm sóc

Hộp thoại “Bạn có chắc chắn muốn xóa lần chăm sóc {thời gian} ({hình thức})?”. OK: fetch DELETE (kèm user_id = :uid), xóa dòng khỏi bảng; nếu xóa lần mới nhất thì customers.next_contact_at lấy lại theo lần mới nhất còn lại.


## No10.[User] Khách hàng > Import CSV

### KHÁCH HÀNG > IMPORT CSV

### 1) CHỌN TỆP

> **Màn hình mẫu:** Tệp CSV · Tải tệp mẫu · Khi trùng mã / email / số điện thoại (Bỏ qua dòng trùng / Cập nhật khách hàng đã có) · Kiểm tra dữ liệu

#### 0) Trạng thái khởi tạo

**Quyền: chỉ user.** Kiểm tra $_SESSION['user'] và users.status = 1 ở đầu trang / API (phía server); admin hoặc chưa đăng nhập thì chuyển về màn hình ĐĂNG NHẬP (API trả lỗi 403). **Dữ liệu riêng từng user (SaaS):** mọi câu truy vấn customers / customer_activities / orders đều có điều kiện `user_id = :uid` (lấy từ session, không lấy từ form / URL); ID trên URL hoặc trong form không thuộc user đang đăng nhập thì xử lý như **không tồn tại**.

Form trống; lựa chọn khi trùng mặc định “Bỏ qua dòng trùng”.

#### 1) Đặc tả giao diện

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Tệp CSV | Chọn tệp |  | Bắt buộc<br>Đuôi .csv, MIME text/csv hoặc text/plain<br>Tối đa 2MB<br>Tối đa 1000 dòng dữ liệu<br>Dòng đầu đúng tiêu đề tệp mẫu | Hãy chọn tệp CSV.<br>Chỉ nhận tệp .csv.<br>Tệp không được quá 2MB.<br>Tệp không được quá 1000 dòng.<br>Dòng tiêu đề không đúng tệp mẫu. | Mã hóa UTF-8 (có hoặc không BOM; bỏ BOM trước khi đọc) |
| 2 | Khi trùng | Nút chọn một | Bỏ qua dòng trùng | Bắt buộc |  | Trùng = cùng mã, hoặc cùng email / số điện thoại với khách hàng đã có **của user** |
| 3 | Tải tệp mẫu | Link | web/import_template.csv |  |  | Tệp mẫu có dòng tiêu đề + 2 dòng ví dụ |

##### Định dạng tệp CSV

| STT | Cột (tiêu đề) | Bắt buộc | Quy định |
|---|---|---|---|
| 1 | code | Không | Như Mã khách hàng ở màn hình Đăng ký; trống = tự sinh |
| 2 | name | Có | Như Tên khách hàng |
| 3 | type | Không | lead hoặc customer (không phân biệt hoa thường); trống = lead |
| 4 | email | Không | Như Email |
| 5 | phone | Không | Như Số điện thoại |
| 6 | facebook | Không | Như Facebook |
| 7 | note | Không | Như Ghi chú |
| 8 | (mỗi dòng) |  | Ít nhất một trong email / phone / facebook (giống kiểm tra liên quan nhiều trường) |

#### 2) Đặc tả thao tác

##### 2.1) Kiểm tra dữ liệu

Upload tệp, đọc bằng fgetcsv(). Kiểm tra **từng dòng** theo các điều kiện của màn hình Khách hàng > Đăng ký, và kiểm tra trùng với DB (của user) và **trùng giữa các dòng trong tệp**. Không ghi DB ở bước này. Kết quả lưu tạm vào $_SESSION['import_preview'] (không lưu tệp gốc lâu dài), chuyển sang bước 2.

### 2) KẾT QUẢ KIỂM TRA

#### 1) Đặc tả giao diện

| STT | Tên trường | Nguồn dữ liệu / Diễn giải |
|---|---|---|
| 1 | Tóm tắt | Tổng số dòng · Hợp lệ · Trùng (sẽ bỏ qua / sẽ cập nhật theo lựa chọn) · Lỗi |
| 2 | Bảng | Dòng (số dòng trong tệp, tính cả dòng tiêu đề), code, name, type, email, phone, Kết quả |
| 3 | Kết quả | Hợp lệ (xanh) / Trùng — bỏ qua hoặc cập nhật {mã} (cam) / Lỗi: liệt kê **tất cả** lỗi của dòng (đỏ) |
| 4 | Lọc nhanh | Ô chọn “Chỉ hiện dòng lỗi” |

#### 2) Đặc tả thao tác

##### 2.1) Nhập N dòng

Ghi các dòng hợp lệ (và dòng trùng nếu chọn Cập nhật) trong **1 transaction**: INSERT customers (user_id = :uid, created = NOW(), converted_at = NOW() nếu type = customer) hoặc UPDATE khách hàng trùng (chỉ của user). Lỗi bất kỳ: rollBack, không nhập dòng nào, báo “Nhập dữ liệu thất bại, chưa có dòng nào được lưu.” Dòng lỗi không nhập. Không có dòng hợp lệ: nút bị vô hiệu.

Thành công: xóa $_SESSION['import_preview'], chuyển sang HOÀN TẤT.

##### 2.2) Chọn lại tệp

Xóa kết quả kiểm tra, quay lại bước 1.

### 3) HOÀN TẤT

> **Màn hình mẫu:** Đã nhập: thêm mới X · cập nhật Y · bỏ qua Z dòng trùng · W dòng lỗi không nhập. · Về danh sách khách hàng


## No11.[User] Đơn hàng > tìm kiếm

### ĐƠN HÀNG > TÌM KIẾM

> **Màn hình mẫu:** Khách hàng · Sản phẩm · Trạng thái thanh toán · Ngày đặt từ · Ngày đặt đến

#### Số đơn hàng tìm thấy: XXX

**Màn hình mẫu — bảng danh sách:**

| STT | Mã đơn | Ngày đặt | Khách hàng | Sản phẩm | SL | Thành tiền | Đã thanh toán | Trạng thái | Thao tác |
|---|---|---|---|---|---|---|---|---|---|
| 1 | DH000320 | <span class="nw">2026-11-27</span> | <a href="#@khct" title="KH00093">Nguyễn Văn An</a> | Gói website cơ bản | 2 | 17.000.000 đ | 17.000.000 đ | <span class="tg ok">Đã thanh toán</span> |  |
| 2 | DH000319 | <span class="nw">2026-11-26</span> | <a href="#@khct" title="KH00086">Bùi Minh Giang</a> | Gói SEO 3 tháng | 1 | 12.000.000 đ | 6.000.000 đ | <span class="tg mot">Thanh toán một phần</span> |  |
| 3 | DH000318 | <span class="nw">2026-11-25</span> | <a href="#@khct" title="KH00079">Hoàng Đức Minh</a> | Phần mềm bán hàng (1 năm) | 1 | 3.600.000 đ | 3.600.000 đ | <span class="tg ok">Đã thanh toán</span> |  |
| 4 | DH000317 | <span class="nw">2026-11-24</span> | <a href="#@khct" title="KH00072">Trần Minh Em</a> | Thiết kế logo | 2 | 5.000.000 đ | 0 đ | <span class="tg huy">Đã hủy</span> |  |

#### 0) Trạng thái khởi tạo

**Quyền: chỉ user.** Kiểm tra $_SESSION['user'] và users.status = 1 ở đầu trang / API (phía server); admin hoặc chưa đăng nhập thì chuyển về màn hình ĐĂNG NHẬP (API trả lỗi 403). **Dữ liệu riêng từng user (SaaS):** mọi câu truy vấn customers / customer_activities / orders đều có điều kiện `user_id = :uid` (lấy từ session, không lấy từ form / URL); ID trên URL hoặc trong form không thuộc user đang đăng nhập thì xử lý như **không tồn tại**.

Lấy các bản ghi orders của user đang đăng nhập (JOIN customers) và hiển thị theo đặc tả kết quả tìm kiếm. Sắp xếp ngày đặt giảm dần, rồi ID giảm dần.

Có phân trang: mặc định 10 dòng / trang, cho chọn 10 hoặc 20 dòng / trang.

#### 1) Đặc tả giao diện

##### 1.1) Bộ lọc tìm kiếm

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi |
|---|---|---|---|---|---|
| 1 | Khách hàng | Ô nhập văn bản |  |  |  |
| 2 | Sản phẩm | Ô nhập văn bản |  |  |  |
| 3 | Trạng thái thanh toán | Ô chọn (chọn nhiều) | Không chọn = tất cả |  |  |
| 4 | Ngày đặt từ | Ô chọn ngày |  |  |  |
| 5 | Ngày đặt đến | Ô chọn ngày |  |  |  |

##### 1.2) Kết quả tìm kiếm

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Diễn giải |
|---|---|---|---|---|
| 1 | Số kết quả tìm kiếm | Nhãn hiển thị | Số bản ghi thỏa mãn điều kiện tìm kiếm |  |
| 2 | STT | Nhãn hiển thị | Số thứ tự tăng dần của bản ghi |  |
| 3 | Mã đơn | Nhãn hiển thị | orders.order_code |  |
| 4 | Ngày đặt | Nhãn hiển thị | orders.order_date (Y-m-d) |  |
| 5 | Khách hàng | Nhãn hiển thị | customers.name (rê chuột hiện mã khách hàng); link sang Chi tiết khách hàng |  |
| 6 | Sản phẩm | Nhãn hiển thị | orders.product_name |  |
| 7 | SL | Nhãn hiển thị | orders.quantity |  |
| 8 | Thành tiền | Nhãn hiển thị | orders.total_amount, định dạng tiền |  |
| 9 | Đã thanh toán | Nhãn hiển thị | orders.paid_amount, định dạng tiền |  |
| 10 | Trạng thái | Nhãn hiển thị | nhãn màu theo orders.payment_status |  |
| 11 | Dòng tổng | Nhãn hiển thị | Dưới số kết quả: Tổng thành tiền (không tính đơn Đã hủy) · Đã thu · Còn phải thu = tổng − đã thu, tính trên toàn bộ kết quả tìm kiếm (không chỉ trang đang xem) |  |
| 12 | Xóa | nút |  | Thực hiện chức năng xóa |
| 13 | Sửa | nút |  | Thực hiện chức năng edit |

#### 2) Đặc tả thao tác

##### 2.0) Tìm kiếm

Khi nhấn Tìm kiếm, gửi bộ lọc và truy vấn bảng orders cùng các bảng liên quan theo điều kiện bên dưới. Trường bỏ trống thì không lọc theo trường đó.

| STT | biểu mẫu search | Kiểu so sánh | trường tương ứng trong DB |
|---|---|---|---|
| 1 | (luôn có) | chính xác ( = ) | orders.user_id = id user đang đăng nhập |
| 2 | Khách hàng | gần đúng ( LIKE %% ) | customers.code hoặc customers.name |
| 3 | Sản phẩm | gần đúng ( LIKE %% ) | orders.product_name |
| 4 | Trạng thái thanh toán | IN (các ô được chọn) | orders.payment_status |
| 5 | Ngày đặt từ | lớn hơn hoặc bằng ( >= ) | orders.order_date |
| 6 | Ngày đặt đến | nhỏ hơn hoặc bằng ( <= ) | orders.order_date |

##### 2.1) Xóa

Khi nhấn Xóa, hiển thị hộp thoại: “Bạn có chắc chắn muốn xóa đơn hàng {thông tin bản ghi được chọn}?”

Nếu nhấn Cancel: sẽ đóng hộp thoại và ko xử lý gì

Nếu chọn OK, xóa bản ghi được chọn trong DB và tải lại danh sách.

Câu DELETE luôn kèm điều kiện user_id = :uid.

Xóa đơn không tự đổi khách hàng về Lead (customers.customer_type giữ nguyên).

##### 2.2) Sửa

Khi nhấn Sửa, chuyển sang màn hình sửa đơn hàng. Truyền ID bản ghi được chọn trên URL để tải đúng dữ liệu.


##### 2.3) Thêm mới

Chuyển sang màn hình Đơn hàng > Đăng ký.

##### 2.4) Xem khách hàng

Bấm tên khách hàng: chuyển sang Chi tiết khách hàng.


## No12.[User] Đơn hàng > Đăng ký

### ĐƠN HÀNG > ĐĂNG KÝ

### 1) NHẬP THÔNG TIN

> **Màn hình mẫu:** Khách hàng · Ngày đặt hàng · Tên sản phẩm · Số lượng · Đơn giá (đ) · Thành tiền (đ) · Trạng thái thanh toán · Số tiền đã thanh toán (đ) · Ghi chú

#### 0) Trạng thái khởi tạo

Hiển thị biểu mẫu trống.

**Quyền: chỉ user.** Kiểm tra $_SESSION['user'] và users.status = 1 ở đầu trang / API (phía server); admin hoặc chưa đăng nhập thì chuyển về màn hình ĐĂNG NHẬP (API trả lỗi 403). **Dữ liệu riêng từng user (SaaS):** mọi câu truy vấn customers / customer_activities / orders đều có điều kiện `user_id = :uid` (lấy từ session, không lấy từ form / URL); ID trên URL hoặc trong form không thuộc user đang đăng nhập thì xử lý như **không tồn tại**.

Các giá trị của khách hàng: customers WHERE user_id = :uid ORDER BY name.

Các giá trị của trạng thái thanh toán: {1: Chưa thanh toán, 2: Thanh toán một phần, 3: Đã thanh toán, 4: Đã hủy}.

#### 1) Đặc tả giao diện

##### 1.1) Các trường thông tin

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Khách hàng | Danh sách chọn | customers của user đang đăng nhập, hiển thị “mã – tên”, sắp theo tên | Bắt buộc<br>Là khách hàng của user đang đăng nhập (kiểm tra lại phía server) | Hãy chọn khách hàng.<br>Khách hàng không hợp lệ. | Mở từ màn hình Chi tiết khách hàng (nút Tạo đơn hàng): chọn sẵn khách hàng đó (customer_id trên URL, cũng phải thuộc user). Gợi ý: danh sách dài thì dùng ô tìm theo mã / tên. |
| 2 | Ngày đặt hàng | Ô chọn ngày | Mặc định: hôm nay | Bắt buộc<br>Đúng định dạng Y-m-d<br>Không sau ngày hôm nay | Hãy nhập ngày đặt hàng.<br>Ngày đặt hàng không hợp lệ.<br>Ngày đặt hàng không được sau hôm nay. |  |
| 3 | Tên sản phẩm | Ô nhập văn bản |  | Bắt buộc<br>Tối đa 200 ký tự | Hãy nhập tên sản phẩm.<br>Không nhập quá 200 ký tự. | Mỗi đơn 1 sản phẩm / dịch vụ; không có bảng sản phẩm (nhập tự do). |
| 4 | Số lượng | Ô nhập số |  | Bắt buộc<br>Số nguyên từ 1 đến 100000 | Hãy nhập số lượng.<br>Số lượng phải là số nguyên từ 1 đến 100000. |  |
| 5 | Đơn giá (đ) | Ô nhập số |  | Bắt buộc<br>Số nguyên từ 0 đến 1.000.000.000 | Hãy nhập đơn giá.<br>Đơn giá phải là số nguyên từ 0 đến 1.000.000.000. | Nhập số không dấu chấm; hiển thị có dấu phân cách hàng nghìn. |
| 6 | Thành tiền (đ) | Nhãn hiển thị (tự tính) |  |  |  | = Số lượng × Đơn giá. JavaScript tự tính khi nhập (chỉ để xem); server tính lại khi lưu, không nhận giá trị gửi từ client. |
| 7 | Trạng thái thanh toán | Danh sách chọn | {1: Chưa thanh toán, 2: Thanh toán một phần, 3: Đã thanh toán, 4: Đã hủy}; mặc định 1 | Bắt buộc | Hãy chọn trạng thái thanh toán. |  |
| 8 | Số tiền đã thanh toán (đ) | Ô nhập số |  | Bắt buộc khi Thanh toán một phần<br>Số nguyên, 0 < số tiền < Thành tiền | Hãy nhập số tiền đã thanh toán.<br>Số tiền đã thanh toán phải lớn hơn 0 và nhỏ hơn thành tiền. | Chỉ hiện và cho nhập khi trạng thái = Thanh toán một phần. Chưa thanh toán / Đã hủy: lưu 0. Đã thanh toán: lưu bằng Thành tiền. |
| 9 | Ghi chú | Ô nhập nhiều dòng |  | Không bắt buộc<br>Tối đa 1000 ký tự | Không nhập quá 1000 ký tự. |  |

##### 1.2) Kiểm tra liên quan nhiều trường

Chỉ kiểm tra khi các trường ở 1.1 đã hợp lệ; lỗi hiển thị phía trên biểu mẫu.

| STT | Điều kiện kiểm tra | Thông báo lỗi |
|---|---|---|
| 1 | Trạng thái = Thanh toán một phần thì 0 < Số tiền đã thanh toán < Thành tiền | Số tiền đã thanh toán phải lớn hơn 0 và nhỏ hơn thành tiền. |
| 2 | Thành tiền (Số lượng × Đơn giá) ≤ 999.999.999.999 | Thành tiền vượt quá giới hạn cho phép. |

#### 2) Đặc tả thao tác

##### 2.1) Xác nhận

Khi nhấn Xác nhận, gửi biểu mẫu và kiểm tra dữ liệu phía server (PHP) theo các điều kiện trong phần Đặc tả giao diện.

Nếu dữ liệu không hợp lệ, hiển thị thông báo lỗi tại trường tương ứng và giữ lại giá trị đã nhập.

Nếu dữ liệu hợp lệ, chuyển sang bước XÁC NHẬN THÔNG TIN.

### 2) XÁC NHẬN THÔNG TIN

> **Màn hình mẫu:** Khách hàng · Ngày đặt hàng · Tên sản phẩm · Số lượng · Đơn giá (đ) · Thành tiền (đ) · Trạng thái thanh toán · Số tiền đã thanh toán (đ) · Ghi chú

#### 0) Trạng thái khởi tạo

Hiển thị các giá trị đã nhập ở bước NHẬP THÔNG TIN (chỉ đọc).

#### 1) Đặc tả giao diện

##### 1.1) Các trường thông tin

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu |
|---|---|---|---|
| 1 | Khách hàng | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 2 | Ngày đặt hàng | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 3 | Tên sản phẩm | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 4 | Số lượng | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 5 | Đơn giá (đ) | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 6 | Thành tiền (đ) | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 7 | Trạng thái thanh toán | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 8 | Số tiền đã thanh toán (đ) | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 9 | Ghi chú | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |

#### 2) Đặc tả thao tác

##### 2.1) Đăng ký

Thêm bản ghi mới (INSERT). Trước khi lưu, kiểm tra lại các điều kiện không trùng; khi lưu thành công, chuyển sang bước HOÀN TẤT.

Quy tắc thêm dữ liệu (INSERT)

| STT | Bảng | Trường | Giá trị lưu |
|---|---|---|---|
| 1 | orders | user_id | id user đang đăng nhập |
| 2 | orders | order_code | Thêm mới: tự sinh DH + 6 chữ số = số lớn nhất trong các mã của user + 1 (không sửa) |
| 3 | orders | customer_id | ID khách hàng được chọn (đã kiểm tra thuộc user) |
| 4 | orders | order_date / product_name / quantity / unit_price / note | giá trị các item tương ứng |
| 5 | orders | total_amount | quantity × unit_price (server tính) |
| 6 | orders | payment_status | mã trạng thái được chọn (1 … 4) |
| 7 | orders | paid_amount | 1, 4: 0 · 2: giá trị nhập · 3: total_amount |
| 8 | customers | customer_type, converted_at | Trong cùng transaction: nếu khách hàng đang là Lead (1) và đơn có trạng thái khác Đã hủy → UPDATE customer_type = 2, converted_at = NOW() (tự chuyển đổi Lead → Khách hàng) |

##### 2.2) Sửa lại

Quay lại bước NHẬP THÔNG TIN và giữ các giá trị đã nhập.

### 3) HOÀN TẤT

> **Màn hình mẫu:** Bạn đã đăng ký thành công đơn hàng. · Trở về trang chủ


## No13.[User] Đơn hàng > Sửa

### ĐƠN HÀNG > SỬA

### 1) NHẬP THÔNG TIN

> **Màn hình mẫu:** Khách hàng · Ngày đặt hàng · Tên sản phẩm · Số lượng · Đơn giá (đ) · Thành tiền (đ) · Trạng thái thanh toán · Số tiền đã thanh toán (đ) · Ghi chú

#### 0) Trạng thái khởi tạo

Hiển thị biểu mẫu với các giá trị tương ứng trong DB của bản ghi được chọn (ID truyền trên URL). Nếu ID không tồn tại, quay về màn hình tìm kiếm.

**Quyền: chỉ user.** Kiểm tra $_SESSION['user'] và users.status = 1 ở đầu trang / API (phía server); admin hoặc chưa đăng nhập thì chuyển về màn hình ĐĂNG NHẬP (API trả lỗi 403). **Dữ liệu riêng từng user (SaaS):** mọi câu truy vấn customers / customer_activities / orders đều có điều kiện `user_id = :uid` (lấy từ session, không lấy từ form / URL); ID trên URL hoặc trong form không thuộc user đang đăng nhập thì xử lý như **không tồn tại**.

Các giá trị của khách hàng: customers WHERE user_id = :uid ORDER BY name.

Các giá trị của trạng thái thanh toán: {1: Chưa thanh toán, 2: Thanh toán một phần, 3: Đã thanh toán, 4: Đã hủy}.

#### 1) Đặc tả giao diện

##### 1.1) Các trường thông tin

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Khách hàng | Danh sách chọn | orders.customer_id | Bắt buộc<br>Là khách hàng của user đang đăng nhập (kiểm tra lại phía server) | Hãy chọn khách hàng.<br>Khách hàng không hợp lệ. | Mở từ màn hình Chi tiết khách hàng (nút Tạo đơn hàng): chọn sẵn khách hàng đó (customer_id trên URL, cũng phải thuộc user). Gợi ý: danh sách dài thì dùng ô tìm theo mã / tên. |
| 2 | Ngày đặt hàng | Ô chọn ngày | orders.order_date | Bắt buộc<br>Đúng định dạng Y-m-d<br>Không sau ngày hôm nay | Hãy nhập ngày đặt hàng.<br>Ngày đặt hàng không hợp lệ.<br>Ngày đặt hàng không được sau hôm nay. |  |
| 3 | Tên sản phẩm | Ô nhập văn bản | orders.product_name | Bắt buộc<br>Tối đa 200 ký tự | Hãy nhập tên sản phẩm.<br>Không nhập quá 200 ký tự. | Mỗi đơn 1 sản phẩm / dịch vụ; không có bảng sản phẩm (nhập tự do). |
| 4 | Số lượng | Ô nhập số | orders.quantity | Bắt buộc<br>Số nguyên từ 1 đến 100000 | Hãy nhập số lượng.<br>Số lượng phải là số nguyên từ 1 đến 100000. |  |
| 5 | Đơn giá (đ) | Ô nhập số | orders.unit_price | Bắt buộc<br>Số nguyên từ 0 đến 1.000.000.000 | Hãy nhập đơn giá.<br>Đơn giá phải là số nguyên từ 0 đến 1.000.000.000. | Nhập số không dấu chấm; hiển thị có dấu phân cách hàng nghìn. |
| 6 | Thành tiền (đ) | Nhãn hiển thị (tự tính) | orders.total_amount |  |  | = Số lượng × Đơn giá. JavaScript tự tính khi nhập (chỉ để xem); server tính lại khi lưu, không nhận giá trị gửi từ client. |
| 7 | Trạng thái thanh toán | Danh sách chọn | orders.payment_status | Bắt buộc | Hãy chọn trạng thái thanh toán. |  |
| 8 | Số tiền đã thanh toán (đ) | Ô nhập số | orders.paid_amount | Bắt buộc khi Thanh toán một phần<br>Số nguyên, 0 < số tiền < Thành tiền | Hãy nhập số tiền đã thanh toán.<br>Số tiền đã thanh toán phải lớn hơn 0 và nhỏ hơn thành tiền. | Chỉ hiện và cho nhập khi trạng thái = Thanh toán một phần. Chưa thanh toán / Đã hủy: lưu 0. Đã thanh toán: lưu bằng Thành tiền. |
| 9 | Ghi chú | Ô nhập nhiều dòng | orders.note | Không bắt buộc<br>Tối đa 1000 ký tự | Không nhập quá 1000 ký tự. |  |

##### 1.2) Kiểm tra liên quan nhiều trường

Chỉ kiểm tra khi các trường ở 1.1 đã hợp lệ; lỗi hiển thị phía trên biểu mẫu.

| STT | Điều kiện kiểm tra | Thông báo lỗi |
|---|---|---|
| 1 | Trạng thái = Thanh toán một phần thì 0 < Số tiền đã thanh toán < Thành tiền | Số tiền đã thanh toán phải lớn hơn 0 và nhỏ hơn thành tiền. |
| 2 | Thành tiền (Số lượng × Đơn giá) ≤ 999.999.999.999 | Thành tiền vượt quá giới hạn cho phép. |

#### 2) Đặc tả thao tác

##### 2.1) Xác nhận

Khi nhấn Xác nhận, gửi biểu mẫu và kiểm tra dữ liệu phía server (PHP) theo các điều kiện trong phần Đặc tả giao diện.

Nếu dữ liệu không hợp lệ, hiển thị thông báo lỗi tại trường tương ứng và giữ lại giá trị đã nhập.

Nếu dữ liệu hợp lệ, chuyển sang bước XÁC NHẬN THÔNG TIN.

### 2) XÁC NHẬN THÔNG TIN

> **Màn hình mẫu:** Khách hàng · Ngày đặt hàng · Tên sản phẩm · Số lượng · Đơn giá (đ) · Thành tiền (đ) · Trạng thái thanh toán · Số tiền đã thanh toán (đ) · Ghi chú

#### 0) Trạng thái khởi tạo

Hiển thị các giá trị đã nhập ở bước NHẬP THÔNG TIN (chỉ đọc).

#### 1) Đặc tả giao diện

##### 1.1) Các trường thông tin

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu |
|---|---|---|---|
| 1 | Khách hàng | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 2 | Ngày đặt hàng | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 3 | Tên sản phẩm | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 4 | Số lượng | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 5 | Đơn giá (đ) | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 6 | Thành tiền (đ) | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 7 | Trạng thái thanh toán | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 8 | Số tiền đã thanh toán (đ) | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 9 | Ghi chú | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |

#### 2) Đặc tả thao tác

##### 2.1) Cập nhật

Cập nhật bản ghi được chọn (UPDATE). Trước khi lưu, kiểm tra lại các điều kiện không trùng; khi lưu thành công, chuyển sang bước HOÀN TẤT.

Quy tắc cập nhật dữ liệu (UPDATE)

| STT | Bảng | Trường | Giá trị lưu |
|---|---|---|---|
| 1 | orders | user_id | id user đang đăng nhập |
| 2 | orders | order_code | Thêm mới: tự sinh DH + 6 chữ số = số lớn nhất trong các mã của user + 1 (không sửa) |
| 3 | orders | customer_id | ID khách hàng được chọn (đã kiểm tra thuộc user) |
| 4 | orders | order_date / product_name / quantity / unit_price / note | giá trị các item tương ứng |
| 5 | orders | total_amount | quantity × unit_price (server tính) |
| 6 | orders | payment_status | mã trạng thái được chọn (1 … 4) |
| 7 | orders | paid_amount | 1, 4: 0 · 2: giá trị nhập · 3: total_amount |
| 8 | customers | customer_type, converted_at | Trong cùng transaction: nếu khách hàng đang là Lead (1) và đơn có trạng thái khác Đã hủy → UPDATE customer_type = 2, converted_at = NOW() (tự chuyển đổi Lead → Khách hàng) |

##### 2.2) Sửa lại

Quay lại bước NHẬP THÔNG TIN và giữ các giá trị đã nhập.

### 3) HOÀN TẤT

> **Màn hình mẫu:** Bạn đã cập nhật thành công đơn hàng. · Trở về trang chủ


## No14.[User] Báo cáo

### BÁO CÁO

> **Màn hình mẫu:** Từ tháng · Đến tháng · Xem báo cáo · [Thẻ số liệu] · Biểu đồ: Khách hàng mới & chuyển đổi theo tháng · Tổng số khách hàng (lũy kế) · Doanh thu & đã thu theo tháng · Số đơn hàng theo tháng · Top 5 khách hàng

#### 0) Trạng thái khởi tạo

**Quyền: chỉ user.** Kiểm tra $_SESSION['user'] và users.status = 1 ở đầu trang / API (phía server); admin hoặc chưa đăng nhập thì chuyển về màn hình ĐĂNG NHẬP (API trả lỗi 403). **Dữ liệu riêng từng user (SaaS):** mọi câu truy vấn customers / customer_activities / orders đều có điều kiện `user_id = :uid` (lấy từ session, không lấy từ form / URL); ID trên URL hoặc trong form không thuộc user đang đăng nhập thì xử lý như **không tồn tại**.

Mặc định: 12 tháng gần nhất tính cả tháng hiện tại (vd 12/2025 → 11/2026). Mọi số liệu chỉ tính trên dữ liệu của user đang đăng nhập.

#### 1) Đặc tả giao diện

##### 1.1) Bộ lọc

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Từ tháng | Ô chọn tháng | 11 tháng trước tháng hiện tại | Bắt buộc<br>≤ Đến tháng | Hãy chọn từ tháng.<br>Từ tháng phải trước hoặc bằng Đến tháng. | Định dạng Y-m |
| 2 | Đến tháng | Ô chọn tháng | Tháng hiện tại | Bắt buộc<br>Không sau tháng hiện tại<br>Khoảng tối đa 24 tháng | Hãy chọn đến tháng.<br>Không chọn tháng trong tương lai.<br>Chỉ xem tối đa 24 tháng. |  |

##### 1.2) Thẻ số liệu (trong khoảng thời gian đã chọn)

| STT | Thẻ | Cách tính | Dòng phụ (so sánh) |
|---|---|---|---|
| 1 | Tổng khách hàng | COUNT customers có created ≤ cuối kỳ | Tăng bao nhiêu % so với đầu kỳ |
| 2 | Khách hàng mới | COUNT customers có created trong kỳ | % so với kỳ trước cùng độ dài |
| 3 | Tỷ lệ chuyển đổi | COUNT customers có converted_at trong kỳ / Khách hàng mới × 100 | Số lead đã chuyển đổi |
| 4 | Doanh thu | SUM(orders.total_amount) có order_date trong kỳ, payment_status ≠ 4 | % so với kỳ trước |
| 5 | Số đơn hàng | COUNT orders có order_date trong kỳ, payment_status ≠ 4 | % so với kỳ trước |
| 6 | Giá trị đơn trung bình | Doanh thu / Số đơn hàng (0 đơn: hiển thị “—”) |  |
| 7 | Còn phải thu | SUM(total_amount − paid_amount) các đơn payment_status IN (1, 2) (tính đến hiện tại) | Số đơn còn nợ |

% thay đổi = (kỳ này − kỳ trước) / kỳ trước × 100, làm tròn 1 chữ số; kỳ trước = 0 thì hiển thị “—”. Tăng: mũi tên ▲ chữ xanh; giảm: ▼ chữ đỏ (kèm ký hiệu, không chỉ dựa vào màu).

##### 1.3) Biểu đồ

| STT | Biểu đồ | Loại | Trục ngang / dọc | Dữ liệu (mỗi tháng trong kỳ) |
|---|---|---|---|---|
| 1 | Khách hàng mới & chuyển đổi | Cột nhóm, 2 chuỗi | Tháng / số khách hàng | Khách hàng mới: COUNT customers GROUP BY DATE_FORMAT(created, '%Y-%m'); Chuyển đổi: COUNT GROUP BY DATE_FORMAT(converted_at, '%Y-%m') |
| 2 | Tổng số khách hàng (lũy kế) | Đường | Tháng / số khách hàng | Số khách hàng có created ≤ cuối tháng (= số trước kỳ + cộng dồn khách hàng mới) |
| 3 | Doanh thu & đã thu | Cột nhóm, 2 chuỗi | Tháng / triệu đồng | SUM(total_amount), SUM(paid_amount) các đơn payment_status ≠ 4 GROUP BY DATE_FORMAT(order_date, '%Y-%m') |
| 4 | Số đơn hàng | Đường | Tháng / số đơn | COUNT orders payment_status ≠ 4 GROUP BY tháng của order_date |
| 5 | Top 5 khách hàng | Bảng |  | 5 khách hàng có doanh thu cao nhất trong kỳ: Mã, Tên (link Chi tiết), Số đơn, Doanh thu, Tỷ trọng % trên tổng doanh thu |

Quy định chung cho biểu đồ:

- Tháng không có dữ liệu vẫn hiển thị với giá trị 0 (PHP tạo sẵn mảng đủ các tháng rồi mới đổ số liệu vào).
- Mỗi biểu đồ 1 trục dọc (không dùng 2 trục y). Khách hàng và tiền là 2 đơn vị khác nhau nên tách thành biểu đồ riêng.
- Có chú giải khi có từ 2 chuỗi; rê chuột vào cột / điểm hiện tooltip “tháng · tên chuỗi: giá trị”.
- Màu: chuỗi 1 xanh dương #2B8ADB, chuỗi 2 cam #C25E1C (đã kiểm tra phân biệt được với người mù màu, tương phản ≥ 3:1).
- Kỳ chưa có dữ liệu nào: hiển thị “Chưa có dữ liệu trong khoảng thời gian này.” thay cho biểu đồ.

#### 2) Đặc tả thao tác

##### 2.1) Xem báo cáo

Validate bộ lọc (client + server). Gọi fetch GET `report.php?from=Y-m&to=Y-m`; API kiểm tra quyền, chỉ tính dữ liệu user_id = :uid, trả JSON:

`{success: true, message: "", data: {months: ["2025-12", …], kpi: {…}, new_customers: […], converted: […], total_customers: […], revenue: […], paid: […], orders: […], top_customers: [{code, name, orders, revenue}]}}`

Trình duyệt vẽ biểu đồ bằng **Chart.js 4** (nạp từ CDN `https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js` hoặc tệp trong web/js). Đổi bộ lọc rồi bấm Xem báo cáo: hủy biểu đồ cũ (chart.destroy()) rồi vẽ lại, không tải lại trang.

Số liệu tiền: server trả số nguyên (đồng); biểu đồ hiển thị đơn vị triệu đồng, thẻ số liệu hiển thị đủ có dấu phân cách hàng nghìn.


## BATCH.Xóa user chưa kích hoạt

### BATCH > XÓA USER CHƯA KÍCH HOẠT

Chương trình chạy nền (cron), không có giao diện.

| STT | Mục | Nội dung |
|---|---|---|
| 1 | Tệp | final-api/batch/delete_inactive_users.php |
| 2 | Lịch chạy | Mỗi giờ, phút 0. Linux: crontab `0 * * * * php /var/www/final-api/batch/delete_inactive_users.php`. Windows / XAMPP: Task Scheduler chạy `C:\xampp\php\php.exe C:\xampp\htdocs\final-api\batch\delete_inactive_users.php` mỗi 1 giờ |
| 3 | Cách chạy | Chỉ chạy bằng PHP CLI: đầu tệp kiểm tra php_sapi_name() !== 'cli' thì exit (không cho gọi qua trình duyệt) |
| 4 | Đối tượng | users có status = 0 AND created < NOW() - INTERVAL 1 DAY |
| 5 | Nhật ký | Ghi 1 dòng mỗi lần chạy vào final-api/batch/log/delete_inactive_users.log: “Y-m-d H:i:s  deleted N users” hoặc “Y-m-d H:i:s  ERROR …” |

#### Xử lý

| Bước | Xử lý |
|---|---|
| 1 | Kết nối DB (app/common/db.php), beginTransaction |
| 2 | SELECT id, email, avatar FROM users WHERE status = 0 AND created < NOW() - INTERVAL 1 DAY |
| 3 | DELETE FROM users WHERE status = 0 AND created < NOW() - INTERVAL 1 DAY |
| 4 | commit; sau đó xóa các tệp avatar (nếu có) trong web/avatar của những user vừa xóa |
| 5 | Ghi nhật ký số user đã xóa; exit(0) |
| 6 | Lỗi (try / catch PDOException): rollBack, ghi error_log() và nhật ký ERROR, exit(1) |

Điều kiện status = 0 nằm trong cả câu DELETE: user kích hoạt đúng lúc batch đang chạy không bị xóa nhầm.

Kiểm thử: tạo user status = 0 với created lùi 25 giờ, chạy `php delete_inactive_users.php` bằng tay, kiểm tra bản ghi đã bị xóa và nhật ký có dòng deleted 1 users.
