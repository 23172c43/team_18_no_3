# TASK10 — Review follow-up

Nhánh `test/member3-final-revalidation` tiếp tục từ HEAD đã review `b9cad0a672ed59971c559e5b308a8786b4e5b085`. Production baseline giữ nguyên `9e0a76d39cfda81a10f5ca521c2fa17292e85b9c`.

**Harness controls: 22 PASS / 0 FAIL. Targeted product test: 0 PASS / 1 FAIL.** Không chạy lại full regression 190 case. Số **176 PASS / 14 FAIL** trong [TASK10.md](TASK10.md) và `evidence/task10/` vẫn là dữ liệu của lượt capture cũ, không cộng vào kết quả follow-up.

## Review matrix

| Finding | Thay đổi | Test/evidence mới | Kết quả |
|---|---|---|---|
| P2: Core suite biến mất khi thiếu directory | Giữ parent `core-acceptance`, raw result, exit code, lỗi; tạo đủ row cho ba child suites bắt buộc | Negative control exit 1 không directory; control môi trường exit 127 | PASS; collector exit 2, execution ERROR/BLOCKED, không bịa case count |
| P2: Thiếu/malformed result artifacts | Contract cố định cho raw suite set, HTTP/Core/Admin results, logs, inventory, trạng thái và accounting | Thiếu HTTP, thiếu từng browser JSON, JSON hỏng, status không hợp lệ, interrupted log | PASS; không mất suite hoặc chuyển thành PASS |
| P2: Verifier chỉ so hai output collector | Verifier dựng lại inventory từ logs/result files gốc được capture; so với tập suite bắt buộc độc lập | Xóa cùng suite khỏi cả summary và inventory; xóa case rồi giảm summary tương ứng; sửa product verdict | PASS; các bộ evidence giả completeness bị từ chối |
| P2: Nhầm integrity với product acceptance | Hai trạng thái riêng; giữ product FAIL khi có case FAIL, BLOCKED khi còn acceptance gaps | Complete artifacts với synthetic product FAIL; CLI integrity exit 0 vẫn product FAIL; dữ liệu case PASS vẫn BLOCKED vì gaps đã khai báo | PASS |
| P2: Whitespace chỉ kiểm working tree | Check baseline-SHA → HEAD, staged và unstaged; log command/phạm vi/exit code | Temporary Git repos: bad committed whitespace + clean worktree, clean commit, staged/unstaged, scoped raw evidence và README lỗi | PASS |
| P3: Encoding và trạng thái bàn giao | Sửa G1/G2; ghi rõ nhánh đã push review; câu chưa push được giới hạn về thời điểm capture lịch sử | Diff documentation và encoding checks | PASS |
| P3: Admin reset finding | Dẫn No2, bước 2: `WHERE id = :id AND reset_requested = 1`, kiểm tra affected rows, dừng nếu 0 dòng | Đối chiếu `docs/No3_quan_ly_khach_hang_crm.md:381` | CONFIRMED; đây không phải điểm chờ quyết định guard |
| P3: Admin locale assertion quá yếu | Bỏ regex một ký tự có dấu, so equality với wording Thao duyệt | Targeted real PHP/MariaDB, expected/actual response và test log | **Product FAIL**: API vẫn trả tiếng Anh |
| Bảo toàn lịch sử | Không sửa bất kỳ byte của 94 files evidence cũ, manifest hoặc provenance cũ | Verifier schema 1; đối chiếu Git blobs tại reviewed HEAD | PASS, không cần migration |

## Collector/verifier contract

`task10_evidence.py` định nghĩa suite contract độc lập với danh sách suite có mặt trong input. Collector không được lấy “suite đang có” làm tập coverage mong đợi. Raw `summary.json` từ runner được giữ trong `raw-suite-results.json`; row parent Core có `unit="suite execution"`, giữ exit code và `raw_result`, nhưng case counts bằng 0. Ba child suites lấy counts từ results thực sự đã ghi; thiếu results thì giữ execution failure riêng và không phát sinh case PASS/FAIL/BLOCKED giả.

Execution status dùng `COMPLETE`, `ERROR`, `BLOCKED`. `BLOCKED` dành cho môi trường được nhận diện rõ (ví dụ missing executable / exit 127 hoặc diagnostic BLOCKED); lỗi thực thi hoặc evidence không hoàn chỉnh dùng `ERROR`. Product assertion FAIL có kết quả đầy đủ vẫn là execution COMPLETE, không biến thành harness failure.

Verifier kiểm tra:

- Manifest hashes và danh sách artifact thực tế; baseline SHA và production source hashes.
- Tập suite bắt buộc, không duplicate/unknown suites; raw exit codes và raw result được giữ nguyên.
- Sự hiện diện và JSON hợp lệ của HTTP, Core browser và Admin browser results; id/status hợp lệ và không duplicate case id trong suite.
- Logs có completion footer; TAP/unittest listings khớp footer, không chấp nhận interrupted/skipped/cancelled run như một suite hoàn tất.
- Inventory được dựng lại từ logs và original result artifacts, không chỉ so inventory/summary do collector tạo. Parent suite không được bịa thêm case counts.
- Case/check accounting, process exit codes, execution completeness và product verdict riêng biệt.

| Tool | Exit 0 | Exit 1 | Exit 2 |
|---|---|---|---|
| `collect_task10.py` | Capture đầy đủ; product có thể FAIL/BLOCKED | Lỗi CLI/I/O không thể hoàn tất collection | Capture INCOMPLETE, có diagnostics và suite-level errors |
| `verify_task10.py` | Artifact integrity/completeness PASS; đọc `product_verdict` riêng | Invalid JSON/status/hash/accounting hoặc evidence không hợp lệ | Thiếu mandatory suite/artifact hoặc execution chưa hoàn tất |
| `task10_whitespace.py` | Cả committed/staged/unstaged PASS | Có scope lỗi whitespace | Không dùng làm quy ước thành công |
| `run_task10_targeted.py` | Product assertion PASS | Product assertion FAIL hoặc lỗi thực thi; xem log/results | Không dùng làm quy ước thành công |

**Backward compatibility:** verifier nhận schema 1 của evidence TASK10 cũ, bắt buộc các suite/log/result artifacts cũ và reconstruct inventory. Schema 1 chưa capture raw parent Core exit record; verifier không bịa lại dữ liệu này. Schema 2 áp dụng đầy đủ raw-parent contract cho các capture mới. Không rewrite/migrate file lịch sử và không tái gán ngày/SHA cũ thành lần chạy mới.

## Whitespace và baseline

`run_task10.py` resolve `origin/main` **một lần** thành SHA trước khi kiểm tra source và ghi `baseline.json`. Cùng SHA đó được truyền vào whitespace checker; collector cũng đọc SHA từ capture thay vì theo `origin/main` đang di chuyển.

Ba command được log riêng:

```text
git diff --check <captured-baseline-SHA> HEAD
git diff --cached --check
git diff --check
```

Giữ attributes chỉ trong raw evidence directories (`-text -whitespace`), không đổi global Git config và không miễn kiểm tra source/docs. Automated test chứng minh README có trailing whitespace vẫn FAIL dù raw evidence được miễn whitespace.

## Admin localization: approval và targeted result

Đặc tả No2 quy định phân trang 10/20 dòng, không ghi nguyên văn message cho `page_size`. Trong review session, **Thao đã duyệt** câu:

> Số dòng mỗi trang phải là 10 hoặc 20.

`test_admin_vietnamese_validation` dùng `assertEqual`, không còn coi bất kỳ chuỗi có một ký tự Unicode là đúng. Wording có căn cứ từ approval của owner, không được gán thành trích dẫn nguyên văn No2.

Targeted execution dùng real Admin login và request `GET /api/admin/users.php?page_size=11` trên PHP/MariaDB/datadir/document root/session/upload-temp/log riêng, `MAIL_DRIVER=log`. Expected HTTP 422 vẫn đúng; `errors.page_size` actual **“Page size must be 10 or 20.”**, khác câu tiếng Việt được duyệt nên test **FAIL**, exit 1. Production không được sửa để làm test PASS.

Runner chỉ chạy đúng một case bị ảnh hưởng; không browser, SMTP hoặc database ứng dụng. Hai lần thử targeted trong quá trình follow-up không được cộng thành hai case; evidence bàn giao là lần capture cuối trong `commands.json`.

## Evidence và commands đã chạy

Evidence follow-up: [evidence/task10-review/](evidence/task10-review/). Đây là review evidence cho các kiểm tra targeted, **không phải full TASK10 capture schema 2**. Không đưa directory này vào full-suite verifier để giả lập 190-case coverage.

| Command | Exit code | Ý nghĩa |
|---|---:|---|
| `python -m unittest discover -s frontend/src/tests/audit -p test_task10_harness.py -v` | 0 | 22 automated controls PASS; không DB/SMTP/browser thật |
| `python frontend/src/tests/audit/task10_checks.py syntax` | 0 | Python AST và Node syntax checks PASS |
| `python frontend/src/tests/audit/task10_whitespace.py --repository . --baseline 9e0a76d39cfda81a10f5ca521c2fa17292e85b9c` | 0 | Committed/staged/unstaged whitespace PASS |
| `python frontend/src/tests/audit/verify_task10.py frontend/src/tests/audit/evidence/task10` | 0 | Legacy integrity/completeness PASS, product verdict vẫn FAIL |
| `python frontend/src/tests/audit/run_task10_targeted.py` | **1** | Targeted product localization assertion vẫn FAIL, có expected/actual evidence |

Chi tiết command arguments, timestamp và exit code nằm trong `commands.json`. Logs được giữ riêng theo command. `targeted-results.json`, `core-http.jsonl`, `tested-source.json` và HTTP logs chỉ chứa synthetic accounts; không copy `.env`, datadir, sessions, credentials thật, mail log hoặc uploads. `provenance.json` ghi reviewed HEAD, source baseline, harness HEAD và approval basis. `validation.json`/`manifest.json` xác nhận production/history không đổi và artifact hashes.

Để tái lập targeted case, cần XAMPP/PHP/MariaDB đã có tại `C:/xampp`; harness không đổi cấu hình toàn máy. Verifier/harness controls dùng Python standard library và temporary Git repositories, không cần DB/SMTP. Không cần full regression khi production và business coverage không đổi.

## Files và delivery

- Sửa: `collect_task10.py`, `verify_task10.py`, `run_task10.py`, `task10_acceptance.py`, `TASK10.md`.
- Tạo: `task10_evidence.py`, `task10_whitespace.py`, `test_task10_harness.py`, `run_task10_targeted.py`, báo cáo này và `evidence/task10-review/`.
- Giữ nguyên production source, `evidence/task10/`, manifest cũ và kết quả lịch sử.
- Review follow-up commits được ghi bên dưới; final documentation/evidence commit và full remote HEAD nằm trong tin bàn giao để tránh hash tự tham chiếu.
- Push thường lên cùng nhánh để ChatGPT review tiếp; không force-push, merge main, sửa production, mở PR hoặc cập nhật issue.

## Remaining issues

Review findings về harness/documentation đã được xử lý. Product locale case vẫn FAIL và cần owner production sửa ở task được giao riêng. Các findings sản phẩm cùng SMTP/Apache/concurrency gaps của TASK10 cũ vẫn giữ trạng thái theo evidence cũ; follow-up không tuyên bố đã retest chúng. Wording page_size đã được owner duyệt, không còn chờ quyết định.


## Review follow-up commit inventory

| SHA | Commit |
|---|---|
| `af48e9f` | test(task10): preserve incomplete executions and validate mandatory evidence |
| `7cac952` | test(task10): cover evidence failures and all whitespace scopes |
| `aae88c0` | test(task10): enforce approved Vietnamese admin validation message |
| `c344b0c` | test(task10): retain blocked acceptance gaps independently of artifact integrity |

Final documentation/evidence commit: xem full HEAD trong tin bàn giao và `git log`.
