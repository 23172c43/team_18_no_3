# TASK10 — Post-merge Regression, Integration & Security Revalidation

**Trạng thái bàn giao hiện tại:** nhánh `test/member3-final-revalidation` đã được push lên GitHub để review. Các SHA, ngày, 176 PASS / 14 FAIL và evidence bên dưới thuộc lượt capture lịch sử; không phải kết quả chạy lại trong review follow-up. Xem [TASK10_REVIEW.md](TASK10_REVIEW.md) cho thay đổi harness, wording đã duyệt và kết quả kiểm thử phần bị ảnh hưởng. Không mở PR, merge hoặc sửa production.

Ngày thực thi: **26/12/2026, Asia/Saigon**. **TASK10 execution: COMPLETE** trong phạm vi kiểm thử và các giới hạn công khai bên dưới. **Product acceptance: FAIL**; chưa đủ điều kiện nghiệm thu toàn hệ thống.

Kết quả cuối: **190 test case duy nhất: 176 PASS, 14 FAIL**. Ngoài ra có **5 technical checks PASS**, **2 nhóm dependency BLOCKED**, **5 nhóm coverage NOT TESTED**. Không cộng assertion SQL, Node parent wrapper hay lượt chạy lại vào số test case. Không dùng kết quả TASK09 lịch sử làm kết quả TASK10.

## A. Git status và phạm vi thay đổi

- Repository: `23172c43/team_18_no_3`.
- Branch bàn giao: `test/member3-final-revalidation`.
- Worktree: `D:/NAM BON/web/team_18_no_3/.task10-worktree`.
- Main/base đã fetch và xác minh: `9e0a76d39cfda81a10f5ca521c2fa17292e85b9c`, đúng SHA được giao.
- Initial workspace: `af49926a895acdfa556c381f06b478b3e7ce7f91`, branch `test/member3-core-e2e`, sạch trước khi tạo worktree.
- Initial TASK10 branch: `9e0a76d39cfda81a10f5ca521c2fa17292e85b9c`.
- TASK09 remote HEAD: `af49926a895acdfa556c381f06b478b3e7ce7f91`.
- Lượt full regression được tính: `%TEMP%/crm_task10_1lka995q/`, test harness lúc bắt đầu `5a992d8d5418a9fd0902d69f240dc153999f5c1e`.
- Các thay đổi sau lượt full regression chỉ bổ sung baseline guard, evidence collector/verifier và tài liệu; không đổi business test hay production. Guard đã được kiểm tra trực tiếp, syntax checks và verifier chạy lại.
- Final HEAD được ghi trong tin bàn giao cuối; xác minh bằng `git rev-parse HEAD`. Không ghi hash tự tham chiếu của chính documentation commit.
- Tại thời điểm capture lịch sử, sau documentation commit `b9cad0a`: **18 commit mới, ahead 18 / behind 0 so với origin/main**, working tree TASK10 sạch. Các commit review follow-up được ghi riêng.
- Workspace gốc vẫn ở TASK09; có directory worktree `.task10-worktree/` chưa tracked tại workspace gốc. Đây là worktree tạo cho TASK10, không phải thay đổi source của nhánh cũ.
- Các local branch được giữ nguyên: `main=0b80d09`, `feature/orders-profile=e4ed91a`, `fix/member3-postmerge-tests=e2db7b1`, `test/member3-core-e2e=af49926`.

**78 production files không đổi** theo SHA256 trước/sau và Git diff. Diff chỉ có tests, fixtures/helpers, runners, evidence và documentation. Không merge/cherry-pick TASK09 toàn nhánh; không đưa `feature/admin-ui-polish` vào baseline. Tại thời điểm capture lịch sử chưa push; sau đó đã push nhánh để review theo yêu cầu của Thao. Không mở PR, merge, cập nhật/đóng issue hoặc bắt đầu TASK11.

Đã đọc global AGENTS.md; repository không có AGENTS.md bổ sung áp dụng. Đã kiểm tra README, CONTRACT, TASK_ASSIGNMENT, đặc tả No3, TASK07/08/09 và TESTING của SQL/Orders/Dashboard/Profile. GitHub Issue #6 (kèm 4 comments), #10 và PR #7/#8/#9/#11 được đọc qua connector; các PR đều merged, #6 closed, #10 open. Snapshot read-only được lưu cạnh báo cáo.

## B. Test summary

| Suite | PASS | FAIL | BLOCKED | NOT TESTED |
|---|---:|---:|---:|---:|
| Format / Orders API / Profile API units | 20 | 0 | 0 | 0 |
| Orders HTTP/SQL | 16 | 0 | 0 | 0 |
| Dashboard HTTP/SQL | 9 | 0 | 0 | 0 |
| Profile/Password HTTP/SQL | 19 | 0 | 0 | 0 |
| Database Foundation / SQL audit | 7 | 0 | 0 | 0 |
| Foundation/Orders/Dashboard/Profile browser fixtures | 39 | 0 | 0 | 0 |
| Orders real API browser, Auth adapter | 5 | 0 | 0 | 0 |
| Dashboard real API browser, Auth adapter | 3 | 0 | 0 | 0 |
| Profile real API browser, Auth adapter | 3 | 0 | 0 | 0 |
| Post-merge production Auth, case riêng sau loại trùng | 1 | 0 | 0 | 0 |
| Core + targeted HTTP/SQL, kế thừa toàn bộ run_core/TASK09 | 24 | 10 | 0 | 0 |
| Core Chromium, production Auth/API | 29 | 3 | 0 | 0 |
| Admin Chromium, production Auth/API | 1 | 1 | 0 | 0 |
| **Tổng test case duy nhất** | **176** | **14** | **0** | **0** |
| Technical checks, đơn vị check | 5 | 0 | 0 | 0 |
| Dependency gaps, đơn vị nhóm | 0 | 0 | 2 | 0 |
| Coverage gaps, đơn vị nhóm | 0 | 0 | 0 | 5 |

Node báo 22 unit tests và 43 fixture tests khi gồm parent wrappers; collector đếm lần lượt **20 và 39 leaf cases**. Post-merge runner chạy **4/4 PASS**, nhưng ba scenario boolean filter, Dashboard destination và login return đã có trong Core nên không cộng lại. `test-inventory.json` có 193 records, 3 records `counted=false`, còn 190 case được tính. `run_core.py` được kế thừa trong Acceptance và không chạy/cộng lần nữa.

5 technical checks: environment/dependencies, PHP lint **33 files**, Node/Python runner syntax, frontend production build, Git diff whitespace check. Build thành công, còn advisory bundle >500 kB (515.34 kB), không phải build failure. Evidence giữ nguyên CRLF/whitespace của logs và patches bằng attributes chỉ trong evidence directory; source/docs vẫn được kiểm tra whitespace bình thường.

SQL có **78 assertion verify**, đối chiếu **55 fields** với đặc tả, import schema/seed, FK/tenant/unique/rollback và negative-control verification. Các assertion này nằm trong 7 case SQL, không cộng thêm vào tổng. Helper chặn cả `KH99999` và `DH999999` khi cạn mã; 100/100 password mẫu có chữ số, kèm kiểm tra implementation đảm bảo chữ số; không suy diễn rằng sampling chứng minh mọi thuộc tính mật khẩu.

Full runner **exit 1** vì lỗi sản phẩm. Lượt cuối không có PHP Warning/Notice/Fatal/Parse hay uncaught PHP diagnostics; browser page errors không xuất hiện. HTTP 500 cố ý do fault injection và HTTP 500 Admin search được giữ trong logs để phân biệt.

### Coverage đã thực thi

| Phạm vi | Evidence thực tế |
|---|---|
| Orders No11–13 | List/search/filter/pagination, validate không ghi, create/edit/delete, 4 payment states, server totals, integer lớn, Lead conversion/cancel, IDOR, rollback, code exhaustion và hai independent LOCK WAIT transactions |
| Dashboard | Hôm nay/quá hạn, top 10, nợ/tổng nợ, tenant scope, empty/loading/error, link Customers/Orders và query |
| Profile/Password | JPG/JPEG/PNG/GIF, MIME/extension/size/pixels, fake/truncated image, re-encode, rollback/cleanup, shared/out-of-scope avatar preservation, password validation/rotation/concurrency, stale session, header refresh |
| PR #11 | Giữ test upload byte `<?php`; bổ sung JPEG nhiễu thật có `<?` trong dữ liệu nén, không nối trailer; `login_at` giữ giá trị session cũ sau profile/password rồi được cập nhật đúng khi chuyển role; ProtectedRoute giữ query và preselection |
| Auth/Foundation | Public/protected routes, User/Admin UI isolation, production login/logout/me/reload, locked account, role overlap, keyboard/loading/validation |
| Register/Activate/Forgot | Three-step registration, validate không ghi, duplicate/password/avatar validation, activate valid/used/expired, real login; non-enumeration, reset flag, 5 requests và sixth 429, throttle expiry và session isolation |
| CSV/Customers | UTF-8/BOM/template/header/size/1000-row limits, duplicate skip/update, preview không ghi, transaction rollback lỗi dòng thứ hai và retry, session/replay protection, Customers sau import, Orders picker, Customer CRUD và rollback |
| Report | 7 KPI trên controlled data, Top 5 theo SQL, 4 Chart.js canvases, month filters, empty data, exact monetary aggregates > JS safe integer, viewports 1440/768/375/320; hai mobile viewport FAIL |
| Admin/Batch bổ sung | Admin list/status/reset filters/pagination, lock/unlock và realtime invalidation, delete guard, reset với mail log, rollback khi log-mail failure; Batch CLI xóa stale inactive user/avatar và HTTP guard 403 |

Không coi các browser dùng Auth adapter hay fixture là bằng chứng production Auth. Core/Admin/Post-merge browsers dùng real login/API, không intercept để làm xanh kết quả.

## C. TASK09 retest matrix

Evidence path trong bảng tính từ `evidence/task10/`.

| ID | Expected | Actual | Status | Evidence | Owner |
|---|---|---|---|---|---|
| T09-01 | Giữ assertion rejection ban đầu; ảnh lưu tuân thủ security policy đã duyệt | GIF trailer vẫn HTTP 200 thay vì 422; fixture inert marker lưu nguyên byte, input SHA256 = stored SHA256, marker còn nguyên | **FAIL** | `suites/core-acceptance/http-results.json`, `registration-storage.json`, `core-http.jsonl` | Nhóm trưởng |
| T09-02 | Password được che ở bước xác nhận | Password và confirmation vẫn xuất hiện trong text UI | **FAIL** | `screenshots/core-acceptance/registration_confirmation_masks_password.png`, `browser-results.json` | Nhóm trưởng |
| T09-03 | true/false/0/1 đều HTTP 200, Customers sau CSV và Dashboard link hoạt động | API matrix PASS; Customers destination và Dashboard → Customers browser PASS | **PASS** | `http-results.json` case `test_customer_boolean_filters`, Core `browser-results.json`, postmerge log | Thành viên 2 |
| T09-04 | Login trả đúng query customer_id và preselect customer | `/orders/new?customer_id=1` được giữ, customer 1 được chọn | **PASS** | Core `browser-results.json`, `real_protected_return_retains_customer_query.png`, postmerge log | Nhóm trưởng/Auth |
| T09-05 | scrollWidth ≤ viewport + 1 tại 375px/320px | Cả hai có `document.scrollWidth=432px` | **FAIL** | `viewport_375__report.png`, `viewport_320__report.png`, geometry trong `browser-results.json` | Nhóm trưởng |

Registration đang dùng `move_uploaded_file()` lưu original; Profile dùng decode/re-encode và PASS cả ảnh chứa byte dễ false-positive. Đây là khác biệt policy cần nhóm trưởng quyết định. **Không kết luận RCE**: không thực thi upload, không kiểm chứng Apache handler. Rejection và sanitization là hai kết quả khác nhau; không đổi assertion TASK09 ban đầu để nhận PASS.

Screenshot/log chỉ dùng synthetic test accounts. Screenshot password plaintext cố ý chứng minh lỗi bằng password fixture, không dùng tài khoản thật. Tokens/cookies/password fields và hash phát sinh trong textual evidence đã được redacted; không commit mail log hay upload payload.

## D. Regression và sai lệch contract mới được xác nhận

### T10-01 — P1: Activity từ UI bị từ chối với datetime dạng phút

- Owner: Thành viên 2.
- Reproduce: real User login; POST `customers/activity.php` với owned `customer_id=4`, `activity_type=1`, content hợp lệ, `activity_at=2026-01-01T10:00`, next-contact sau thời điểm đó. UI `ActivityModal.jsx` tạo đúng dạng 16 ký tự này.
- Expected: HTTP 200 với ngày hợp lệ trong quá khứ. Actual: **422**, `activity_at: Invalid activity time.`. Dạng có seconds PASS; ngày không tồn tại `2026-02-30` bị từ chối đúng.
- Location: `final-api/api/customers/activity.php:7`; parser thêm `:00` khi parse nhưng so chuỗi format 19 ký tự với input 16 ký tự. `frontend/src/pages/customers/ActivityModal.jsx` dùng datetime-local và `slice(0,16)`.
- Evidence: HTTP case `test_activity_valid_seconds_and_minutes`, `core-http.jsonl`.
- Đề xuất: normalize một canonical datetime trước cả parse và round-trip comparison, giữ rejection ngày không tồn tại; thêm real UI activity regression sau bản sửa.

### T10-02 — P1: Admin search trả 500

- Owner: Thành viên 2.
- Reproduce: Admin login → GET `/api/admin/users.php?q=seller.one`; browser `/admin/users` nhập `seller.one` → Lọc.
- Expected: HTTP 200 với user phù hợp. Actual: **500**, `Unable to load users.`; PHP log ghi native prepare invalid parameter.
- Location: `final-api/api/admin/users.php:17`, cùng placeholder `:q` lặp trong OR, trong khi PDO dùng native prepares. Query lặp ở lines 23/28 là finding maintainability riêng.
- Evidence: HTTP case `test_admin_search_native_prepares`, Admin browser case `admin search real results`, runtime log và screenshot tương ứng.
- Đề xuất: placeholder riêng cho email/name và giữ bind values rõ ràng; retest tên/email, wildcard, Unicode, filter và pagination kết hợp.

### T10-03 — P1: Admin reset không kiểm tra pending flag

- Owner: Thành viên 2; phối hợp nhóm trưởng/shared contract.
- Reproduce: đặt `reset_requested=0` trong DB fixture; Admin POST `user_action.php` `{id:1,action:"reset"}`.
- Expected theo No2: không đổi password nếu không còn pending request; conditional UPDATE phải có `reset_requested=1` và kiểm tra affected rows.
- Actual: HTTP 200, password hash vẫn thay đổi; tạo mail log mới. Chứng minh thiếu guard bằng sequential replay/nonpending case; chưa tuyên bố đã chạy concurrent admin reset.
- Location: `final-api/api/admin/user_action.php:12` chỉ có `WHERE id=:id`.
- Evidence: `test_admin_reset_replay_requires_pending_flag`. Normal pending reset, reset flag clear, generated password verification và mail-failure rollback đều PASS.
- Finding đã được xác nhận bởi đặc tả **No2, bước 2** (`docs/No3_quan_ly_khach_hang_crm.md:381`): conditional UPDATE phải có `reset_requested = 1`, kiểm tra affected rows và dừng khi không cập nhật được dòng nào. Quy tắc guard này không chờ quyết định mới. Đề xuất triển khai đúng No2; đồng bộ TASK_ASSIGNMENT đang khác đặc tả về giá trị flag.

### T10-04 — P2: Sai HTTP status khi User gọi Admin

- Owner: Nhóm trưởng/Auth và Thành viên 2.
- Reproduce: real User login → GET `/api/admin/users.php`.
- Expected theo CONTRACT: 403. Actual: **401**. Truy cập vẫn bị chặn; đây không phải privilege bypass, nhưng interceptor có thể coi là hết session.
- Location: `final-api/api/admin/users.php:5`, `final-api/app/common/auth.php:133` (`requireAdmin()` kiểm tra admin key trước khi phân biệt User).
- Evidence: `test_admin_role_permissions`; lock/unlock và realtime invalidation độc lập PASS.
- Đề xuất: thống nhất middleware phân biệt anonymous 401 và wrong-role 403.

### T10-05 — P2: Localization của Customers/Activity/Admin/helpers không đúng đặc tả

- Owner: Thành viên 2, nhóm trưởng duyệt wording.
- Reproduce: Customers save name rỗng; Activity activity_type=99 với datetime có seconds hợp lệ; Admin `page_size=11`; CLI helper `generateRandomPassword(7)` trong private environment.
- Expected: message tiếng Việt theo đặc tả. Actual lần lượt: `Name is required.`, `Invalid activity type.`, `Page size must be 10 or 20.`, `Password must be at least 8 characters.`.
- Location: `customers/save.php:12`, `customers/activity.php:10`, `admin/users.php:11`, `app/common/helpers.php:9`.
- Evidence: 4 locale HTTP/helper cases trong `http-results.json` và expected/actual trong full log. Không tuyên bố exhaustive verification mọi message chỉ từ bốn sample này.
- Đề xuất: khôi phục message tiếng Việt, review success/error messages còn lại và bổ sung message matrix.

Cập nhật review: assertion Admin `page_size` của lượt capture cũ chỉ kiểm tra ký tự Unicode, chưa đủ để chứng minh đúng wording. Thao đã duyệt expected message **“Số dòng mỗi trang phải là 10 hoặc 20.”** trong review follow-up. Test hiện dùng equality chính xác và đã chạy targeted; xem evidence mới trong `evidence/task10-review/`. Đặc tả No2 chỉ quy định 10/20 dòng, không cung cấp nguyên văn message này; không quy attribution wording đã duyệt thành câu nguyên văn từ đặc tả. Kết quả capture cũ không bị sửa.

14 case FAIL tương ứng **8 nhóm lỗi sản phẩm/contract**: ba nhóm TASK09 còn lại và năm nhóm T10 trên. T09-01 có hai HTTP assertions, T09-05 hai viewport cases, T10-02 có HTTP + browser, T10-05 có bốn case. Không gọi đó là 14 lỗi độc lập.

## E. Issue #10 status

| Nội dung | Kết quả TASK10 | Rủi ro/giới hạn |
|---|---|---|
| Customers/Activity message tiếng Anh | **FAIL**, tái hiện HTTP thật | Đã test representative messages, chưa audit runtime toàn bộ message |
| Admin/shared helpers message | **FAIL**, HTTP/CLI thật | Cần thống nhất ngôn ngữ toàn API |
| PHP dồn dòng | **CONFIRMED — maintainability**, không cộng thành functional FAIL | Helpers 11 dòng/max 1040; save 25/max 1881; activity 14/max 1378; Admin users 29/max 759 ký tự/dòng |
| Query chính Admin lặp / closure / biến stmt | **CONFIRMED — maintainability** | Chuỗi SELECT xuất hiện hai lần; không tự suy diễn duplicate query gây sai dữ liệu |
| Dự đoán Orders test sẽ FAIL | **Không xác nhận**: Orders 16/16 PASS | Không dùng nội dung issue thay cho evidence |
| Customer CRUD / syntax LIMIT FOR UPDATE | **PASS** | Validate không ghi, create/update/delete, owner rejection và fault rollback đã chạy |
| need_contact / page=0 | **PASS** | true/false/0/1 HTTP 200; page=0 HTTP 422 |
| Activity invalid calendar date | **PASS cho rejection** | Phát hiện regression datetime phút riêng tại D/T10-01 |
| Transaction sau PR #8 | Customer save, CSV rollback và SQL integrity **PASS** | Concurrent activity delete/reschedule vẫn NOT TESTED; source có row lock không thay thế test concurrency |
| Admin list/status/reset filter/pagination/lock | **PASS cho các case đã chạy** | Search q **FAIL**; wrong-role status **FAIL**; pending flag reset **FAIL** |
| Admin reset / Batch mở rộng | Log-driver reset/rollback và Batch CLI/HTTP guard **PASS** | SMTP delivery BLOCKED; reset concurrency, batch races và avatar edge cases NOT TESTED |

Không sửa production thuộc Member2 hay nhóm trưởng. Issue #10 vẫn open và không được cập nhật bằng tool.

## F. Evidence, môi trường và tái lập

- Báo cáo: `frontend/src/tests/audit/TASK10.md`.
- Evidence: [evidence/task10/](evidence/task10/).
- Summary/accounting: [summary.json](evidence/task10/summary.json), [test-inventory.json](evidence/task10/test-inventory.json).
- Provenance: [baseline.json](evidence/task10/baseline.json), [collection.json](evidence/task10/collection.json), [harness.diff](evidence/task10/harness.diff).
- Hashes: [production-manifest.json](evidence/task10/production-manifest.json), [manifest.json](evidence/task10/manifest.json). Artifact manifest không tự hash chính nó.
- Browser/HTTP/SQL: `suites/`, full test/build/lint logs trong `logs/`, PHP HTTP logs trong `runtime/`, **37 screenshots** trong `screenshots/`.
- Integrity verifier xác nhận **93 artifact hashes**, 78 production hashes, accounting và known-secret-pattern scan. Git index bytes cũng đã được đối chiếu với manifest để phát hiện autocrlf làm đổi evidence. Attributes chỉ áp dụng evidence, không đổi global Git config.
- PHP 8.2.12, MariaDB 10.4.32, Python 3.12.10, Node 26.13.0, Vite 6.4.6, Playwright Core 1.64.1, Chromium 156.0.8078.4; package versions đầy đủ trong `dependency-versions.json`.

Private MariaDB datadir/database mới, random loopback ports, PHP document root/session/upload-temp/avatar/log riêng; `MAIL_DRIVER=log`. GD chỉ bật cho child Profile/Core PHP bằng `-d extension=gd`. SQL default-GD probe vẫn xác nhận default PHP thiếu GD trả 500 fail-closed và DB không đổi. Không đọc `.env` production, không dùng database ứng dụng, không gửi SMTP, không chỉnh global XAMPP hay đồng hồ máy.

`run_integration.py` cũ đã được kiểm tra: có temporary source overlay và dependency junction. TASK10 thay bằng orchestration trực tiếp worktree baseline, **không source overlay**; giữ nguyên runner cũ để bảo toàn lịch sử. `run_core.py` được dùng qua inheritance, `run_postmerge.py`, Orders/Dashboard/Profile/SQL runners đều thực thi. SQL helper probe đọc đúng blob `origin/main` đã xác minh. Document root của Acceptance được so byte với source trước khi test.

Dependency junction `frontend/node_modules` chỉ tái sử dụng installation sẵn có; cache/output của các Vite servers do master chạy nằm trong TEMP. **Không xóa đệ quy worktree hay TEMP copy có junction**. Không cài package, đổi package lock hay cấu hình XAMPP toàn máy. Chỉ dừng các child processes được harness tạo; không stop dịch vụ/process khác.

Lượt phát triển đầu đã lộ lỗi test sau merge: biến `gif` chưa định nghĩa, fixture thiếu `login_at`, SQL probe không bắt exception cạn mã mới, Admin fixture/selector thiếu và Dashboard bootstrap dùng Register đã redirect. Đã sửa fixtures/helpers/selectors và giữ toàn bộ business/security assertions; postmerge assertion cũ mong boolean 422 được cập nhật thành **200 theo contract PR #8**, cùng regression destination vẫn bắt buộc 200. Không skip/todo/xfail. PHP Notice upload-temp của SQL harness ở lượt trước đã được cách ly; lượt cuối không còn diagnostics. Các lượt cũ giữ trong TEMP, không cộng vào kết quả cuối, không đụng evidence/task09.

Tái lập từ TASK10 worktree trên Windows/XAMPP với dependencies hiện có:

```powershell
$env:PYTHONDONTWRITEBYTECODE='1'
$env:PYTHONIOENCODING='utf-8'
$env:PLAYWRIGHT_MODULE='D:/NAM BON/SE/document-inteligence/.worktrees/issue-7/frontend/node_modules/playwright-core/index.mjs'
$env:CHROMIUM_EXECUTABLE="$env:LOCALAPPDATA/ms-playwright/chromium-1248/chrome-win64/chrome.exe"
python frontend/src/tests/audit/run_task10.py
# Exit 1 là kết quả hiện tại vì các regression được giữ nguyên.
# Dùng directory TASK10 artifacts mới được in ra:
python frontend/src/tests/audit/collect_task10.py '<TASK10_ARTIFACTS>' --destination '<NEW_EVIDENCE_DIRECTORY>'
python frontend/src/tests/audit/verify_task10.py '<NEW_EVIDENCE_DIRECTORY>'
git diff --check origin/main
```

Thay hai browser paths bằng installation sẵn có của máy chạy; runner PHP/MariaDB hiện tái sử dụng Windows defaults `C:/xampp`. Không dùng collector để ghi đè evidence đã có; nó từ chối destination tồn tại. Verifier integrity PASS không có nghĩa product acceptance PASS; FAIL sản phẩm nằm trong summary và expected/actual logs.

**BLOCKED (2 dependency groups):** SMTP delivery không có môi trường test được cấp; actual Apache/GD/static-upload handler deployment không có baseline cấu hình được kiểm chứng. Log-driver mail thành công không chứng minh SMTP delivery.

**NOT TESTED (5 coverage groups):** concurrent register/activate/import writers; activity delete/reschedule races; concurrent Admin reset và Admin shared-avatar cleanup; exact huge-number chart tooltips/concurrent report snapshots; Batch concurrent activation và shared/path-manipulated avatars. Không tuyên bố PASS cho các nhóm này. ESLint/TypeScript checks không có script/config tương ứng trong project hiện tại.

## G. Commit inventory và file inventory

Inventory ở cuối báo cáo giữ nguyên các commit trước documentation commit lịch sử `b9cad0a`; tổng cộng 18 commit ở lần bàn giao đó. Commit review follow-up nằm trong báo cáo riêng và `git log`. Mỗi commit có mục đích thật, không empty commit hoặc chia theo số lượng giả tạo.

## H. Final verdict và bàn giao

- **TASK10 execution: COMPLETE**: baseline đã xác minh, production giữ nguyên, các suite bắt buộc chạy, retest đủ 5 lỗi TASK09, Issue #10 được đánh giá bằng evidence và có hướng dẫn tái lập.
- **Product acceptance: FAIL**: ba nhóm lỗi TASK09 vẫn tồn tại cùng năm nhóm regression/contract mới. Deployment/SMTP còn BLOCKED, một số edge/concurrency coverage được ghi NOT TESTED.
- **Thành viên 3**: Orders/Dashboard/Profile/SQL và compatibility tests PASS trong môi trường cô lập; không phát hiện failure sản phẩm trong các module này ở coverage đã chạy. Report overflow vẫn FAIL theo owner nhóm trưởng trong yêu cầu; Member3 phối hợp CSS khi được giao. Không suy rộng thành nghiệm thu toàn bộ phần chưa test.
- **Nhóm trưởng**: thống nhất Registration/Profile upload policy; xử lý registration password masking, Report responsive grid; phối hợp wrong-role status; cung cấp Apache/GD/upload/SMTP test environment và chốt monetary representation Report. TASK10 không đổi number/string contract.
- **Thành viên 2**: sửa Activity datetime phút, Admin native search placeholders, reset pending guard, message tiếng Việt; format source và loại query lặp trong PR riêng đã được duyệt.
- **Đề xuất TASK11**: các owner sửa đúng findings theo contract; Member3 retest targeted cases và full regression, bổ sung coverage concurrency/deployment được cấp. Đây chỉ là đề xuất, chưa triển khai TASK11.
- Tại thời điểm capture lịch sử đã dừng ở local commits; sau đó nhánh đã được push để Thao và ChatGPT review theo yêu cầu. Review follow-up tiếp tục trên cùng nhánh, push thường, không force-push, mở PR, merge hay thay đổi Issue #6/#10.

### G1. Commit inventory trước documentation commit lịch sử

| SHA | Commit / mục đích |
|---|---|
| `0fc0af6` | test(task10): restore TASK09 coverage and sanitized HTTP evidence |
| `6e80fbf` | test(task10): orchestrate isolated baseline regression and static checks |
| `34b0f32` | test(task10): add targeted security admin activity and browser revalidation |
| `8d7f6b8` | test(task10): repair merged profile fixtures without weakening security checks |
| `3dc1159` | test(task10): assert helper exhaustion rejection and password digit contract |
| `b7c701b` | test(task10): align foundation fixtures with merged admin and auth contracts |
| `279ec42` | test(task10): verify stable login timestamps and independent admin permissions |
| `269fdbe` | test(task10): cover compressed JPEG bytes and customer code exhaustion |
| `57fbf26` | test(task10): verify rollback paths and real admin browser workflows |
| `2695f9f` | test(task10): collect allowlisted evidence and count unique leaf cases |
| `9c20763` | docs(task10): retain read-only issue and merged PR verification snapshots |
| `5a992d8` | test(task10): isolate SQL upload temp and record coverage gaps accurately |
| `1d0d229` | test(task10): keep evidence out of reproducible harness diffs |
| `d16382d` | test(task10): reject production drift before running baseline suites |
| `52b80fe` | test(task10): verify artifact integrity accounting and known secret patterns |
| `8d91908` | test(task10): preserve evidence bytes using existing scoped attributes |
| `bc0d566` | test(task10): retain sanitized revalidation evidence and byte manifests |

### G2. Files tạo hoặc sửa ngoài evidence ở lượt capture lịch sử

Tất cả nằm trong tests/documentation; không có production code thay đổi.

- `final-api/api/orders/tests/fixture.php`
- `final-api/api/orders/tests/run_orders.py`
- `final-api/api/user/tests/fixture.php`
- `final-api/api/user/tests/run_profile.py`
- `final-api/sql/tests/main_helpers_probe.php`
- `final-api/sql/tests/run_audit.py`
- `frontend/src/tests/audit/TASK10.md`
- `frontend/src/tests/audit/collect_task10.py`
- `frontend/src/tests/audit/postmerge.real.browser.mjs`
- `frontend/src/tests/audit/run_core.py`
- `frontend/src/tests/audit/run_task09.py`
- `frontend/src/tests/audit/run_task10.py`
- `frontend/src/tests/audit/task09.browser.mjs`
- `frontend/src/tests/audit/task10.admin.browser.mjs`
- `frontend/src/tests/audit/task10.browser.mjs`
- `frontend/src/tests/audit/task10_acceptance.py`
- `frontend/src/tests/audit/task10_checks.py`
- `frontend/src/tests/audit/task10_github_snapshot.json`
- `frontend/src/tests/audit/task10_issue10_snapshot.json`
- `frontend/src/tests/audit/task10_issue6_comments.json`
- `frontend/src/tests/audit/verify_task10.py`
- `frontend/src/tests/dashboard/dashboard.browser.mjs`
- `frontend/src/tests/member3-foundation.browser.mjs`
- `frontend/src/tests/profile/vite_real.mjs`

Evidence lịch sử: 94 files được allowlist trong `evidence/task10/` (gồm manifest), kiểm tra nội dung bằng artifact manifest; không liệt kê lặp toàn bộ screenshot/log ở đây.
