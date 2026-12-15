# TASK 09 — Core browser E2E and security acceptance

Execution date: **15 December 2026, Asia/Saigon** (client date). Repository
`23172c43/team_18_no_3`; tested production base `0b80d09152549564fcd64757c35482b9de79fba3`.

**Acceptance FAIL.** Seven failing assertions describe five application defects.
No production changes, assertion skips, expected-failure inversions or Auth mocks.

## Git and isolation

Initial working tree was clean on `fix/member3-postmerge-tests`. Fetched
`origin/main`, created **new** `test/member3-core-e2e` directly from that base.
Protected branch remains `e2db7b18ce98ede4fea8381070da75aafaeaf7e1`.
No changes to PR #7, rebase, force push, main merge or new PR.
Only tests, runner and evidence/documents are committed. Final commit SHA is in
the delivery message (`git rev-parse HEAD`); no self-referential commit hash here.

MariaDB **10.4.32**, PHP **8.2.12**, headless Chromium using Playwright Core,
real Vite proxy → production PHP endpoints → real SQL. Each HTTP case creates a
new database in an independently initialized MariaDB datadir on a private random
loopback port. Browser tests share a fresh fixture database and use independent
browser contexts with production login. PHP document root, sessions, upload temp,
avatar directory and mail log are private. No application `.env`, application
database, SMTP or global XAMPP configuration is used. GD is enabled for the child
PHP processes only. The 10 minute throttle test ages only the private session's
timestamps; it does not alter the host clock. All owned servers are stopped.

`run_core.py` carries forward Member3's earlier HTTP tests from the protected
branch, with request/response evidence logging added. The protected branch itself
is unchanged. Production file SHA256 values are recorded in the evidence manifest.

## Executed results

Counts are individual test cases, not assertions; no parent wrappers, skips or
cancellations. Cases in a row combine related checks; they are not claims of
exhaustive coverage of all inputs.

| Suite | PASS | FAIL | BLOCKED |
| --- | ---: | ---: | ---: |
| Core HTTP + SQL | 15 | 1 | 0 |
| Core Chromium business flows + 20 viewport cases | 26 | 6 | 0 |
| Existing Format / Orders API / Profile API unit regressions | 21 | 0 | 0 |
| Vite production build | 1 | 0 | 0 |
| External SMTP delivery acceptance (dependency, not an executed assertion) | 0 | 0 | 1 |
| **Total** | **63** | **7** | **1** |

Full runner exits **1** because application assertions fail. No runtime errors
were recorded in any of the 32 Chromium cases, and the private PHP HTTP logs have
no PHP Warning/Fatal/Notice. Build has the existing >500 kB bundle advisory.

| Scope | Evidence / result |
| --- | --- |
| Registration | Browser enter → validate → edit/back → confirm → success; real PNG upload; validate leaves DB/files unchanged; commit inactive; duplicate/invalid password/confirmation/avatar errors; inactive login denied; activation then real login/me PASS |
| Activation | Real valid token, consumed token, invalid and expired HTTP states; valid and expired/invalid browser states; token fields cleared PASS |
| Registration security | Confirmation leaks plaintext password FAIL; GIF with executable trailer accepted FAIL; malformed/SVG/oversized avatar rejection PASS |
| Forgot password | Keyboard/initial focus, associated label/error, success; known/unknown equal HTTP envelopes and browser notices; DB flag/time; five attempts allowed, sixth 429; expired 600-second window and separate session work; password unchanged PASS |
| CSV | Actual UTF-8 template and BOM; bad header, empty data, invalid UTF-8/NUL, >1000 rows and >2 MB rejected; duplicate in file; existing duplicate skip/update; preview no writes; confirm/replay; clear and logout/switch-user isolation PASS |
| CSV transaction | Trigger rejects **second** row; HTTP 400 generic response; total count unchanged and first row absent; remove trigger and retry same preview inserts both PASS |
| CSV browser integration | Upload → preview → confirm → success, SQL count, actual Orders picker/preselection PASS; Customers destination FAIL on boolean filter contract |
| Reports | All seven KPI formulas on controlled fixture; empty dataset; previous period zero; invalid/reversed/future/too-long ranges; tenant/admin restrictions; six customers verify exact Top 5 SQL ordering; money beyond JS safe integer remains exact in KPI/month/top-customer strings PASS |
| Reports browser | Month filter, seven cards, four rendered Chart.js canvases, SQL revenue comparison, Top customer link target, invalid filter then valid retry, empty dataset PASS |
| Dashboard / Orders | CSV → order → Lead conversion → Customer detail → Report money matches SQL; Orders debt totals match; Dashboard contact navigation and anonymous Orders return query FAIL |
| UX | Registration keyboard validation, disabled/loading with network latency, real network failure and successful retry with retained form PASS; four viewport sizes × Register/Forgot/Activate/Import/Report; Report 375/320 FAIL, other 18 viewport cases PASS |

The report browser validates chart mounting and associated real API values. It
does not prove pixel-level chart correctness or exact floating-point tooltip
precision for very large scaled numbers. Exact large money assertions are API/SQL.

## Defects — proposed update for Issue #6

This is a reviewable issue update draft; Issue #6 has **not** been posted to or
edited. Owners should coordinate production fixes. Every failing assertion remains
enabled, and evidence below comes from the final run.

### T09-01 — Registration avatar retains executable trailer (team lead)

`final-api/api/user/register.php:66` trusts `getimagesize`; line 137 moves the
original upload without the rejection/re-encoding protections in Profile.

Reproduce: multipart `POST /api/user/register.php`, valid registration fields
(`phase=commit`, synthetic email `task08@example.test`, valid password/confirmation,
name), `avatar=poly.gif`, real valid GIF bytes followed by
`<?php echo "TASK09"; ?>`. Expected 422 with avatar error under the security
acceptance test; observed **200**:

```json
{"success":true,"message":"Đăng ký thành công. Vui lòng kiểm tra email để kích hoạt.","data":{"email":"task08@example.test"}}
```

Profile's existing security test requires this kind of upload to be rejected.
This finding demonstrates inconsistent upload validation and acceptance of the
trailer, **not server-side execution**. The test never executes uploaded code.
Recommend aligning registration's image processing with the agreed Profile policy.
Evidence: `http-tests.log`, `core-http.jsonl` case
`test_registration_rejects_executable_trailer`.

### T09-02 — Password visible at registration confirmation (team lead)

`frontend/src/pages/auth/RegisterPage.jsx:253` and `:257` render both passwords as
plain `<span>` text. Reproduce `/register` → complete valid form → **Xác nhận**.
POST validate returns 200, database unchanged, but the response UI displays
`Task09Password2026` twice in body text. Expected masked password confirmation.
Evidence: `registration_confirmation_masks_password.png` and browser JSON record.

### T09-03 — Customers boolean filters return 422 (Member2)

`frontend/src/pages/customers/CustomerListPage.jsx:8` makes `need_contact` a boolean;
`frontend/src/api/customerApi.js:5` forwards it. Backend
`final-api/api/customers/index.php:25` accepts only `''`, `'0'`, `'1'`.

Reproduce A: import CSV successfully, open `/customers` (the completion link's
destination). Actual request includes **`need_contact=false`**. Reproduce B:
`/home` → **Xem tất cả** for contact reminders → `/customers?need_contact=1`;
actual request includes **`need_contact=true`**. Both return **422**, expected 200:

```json
{"success":false,"message":"Dữ liệu không hợp lệ.","errors":{"need_contact":"Bộ lọc không hợp lệ."}}
```

Imported row exists in SQL and Orders picker, but Customers does not render its
list. Two browser assertions FAIL; this is one defect. Recommend agreeing on and
serializing the boolean contract. Evidence: `imported_customer_visible_in_Customers_destination.png`,
`dashboard_contact_link_real_API.png` and exact request URLs/responses in browser JSON.

### T09-04 — Login loses Orders customer query (team lead/Auth)

`frontend/src/components/layout/ProtectedRoute.jsx:25` stores only pathname;
`frontend/src/pages/auth/LoginPage.jsx:48` uses that return value. Reproduce from
an anonymous context: `/orders/new?customer_id=1` → login → submit real credentials.
`POST /api/auth/login.php` returns **200**, browser navigates to `/orders/new`
with empty search. Expected `/orders/new?customer_id=1`. Authenticated CSV picker
preselection passes in the separate business test. Recommend preserving pathname
and search. Evidence: `real_protected_return_retains_customer_query.png`, browser JSON.

### T09-05 — Report chart grid overflows small viewports (team lead)

`frontend/src/pages/report/ReportPage.jsx:423` sets `minmax(420px, 1fr)`.
Reproduce real authenticated `GET /report` with data (report API 200):
375px and 320px viewports both have **document.scrollWidth = 432px**. Expected
document width ≤ viewport + 1px. Canvas/grid right edges exceed the viewport.
1440px and 768px pass. Two viewport assertions FAIL; this is one defect.
Recommend a chart grid minimum that fits the available width.
Evidence: `viewport_375__report.png`, `viewport_320__report.png`, browser JSON geometry.

## BLOCKED and NOT TESTED

- **BLOCKED (1 dependency group):** actual SMTP delivery; no team-authorized SMTP
  test environment was supplied. No SMTP connection is attempted. Registration
  mail generation/activation URL is tested only with `MAIL_DRIVER=log`.
- **NOT TESTED:** deployment Apache/static-handler behavior, global XAMPP GD,
  simultaneous activation/registration/import races, Admin reset delivery, batch
  deletion, exhaustive CSV dialects and malformed quoting, all possible accessibility
  rules/screen readers, visual chart tooltip precision. These are not PASS.
- The viewport checks exercise completed initial pages; they do not claim every
  wizard state at every size. Success screens, form validation, retry and focus
  are exercised by separate business cases. Cases fail immediately at their first
  assertion, and later checks in those failed cases are not claimed as executed.

## Evidence and reproduction

[Evidence directory](evidence/task09/) contains 32 screenshots, HTTP request/response
JSONL, per-case browser records, raw suite/build/unit logs, summary and SHA256
manifest. All accounts/passwords/tokens visible in evidence are disposable test
fixtures. No real credentials, `.env`, DB datadir, PHP sessions or uploaded payload
files are copied into Git. Full private artifacts remain at
`%TEMP%/crm_orders_test_4kiffg74/` on the execution host.

Prerequisites: local XAMPP at `C:/xampp` (PHP, GD, MariaDB installation tools),
Python 3, Node, installed frontend dependencies, Playwright Core and Chromium.
No additional package install or global config edit was needed on this host.
Set the two browser paths to your existing installation:

```powershell
$env:PYTHONDONTWRITEBYTECODE='1'
$env:PYTHONIOENCODING='utf-8'
$env:PLAYWRIGHT_MODULE='D:/NAM BON/SE/document-inteligence/.worktrees/issue-7/frontend/node_modules/playwright-core/index.mjs'
$env:CHROMIUM_EXECUTABLE="$env:LOCALAPPDATA/ms-playwright/chromium-1248/chrome-win64/chrome.exe"
python frontend/src/tests/audit/run_task09.py
# Expected exit 1 while the seven application failures remain.
# Use the printed artifact directory in the following command:
python frontend/src/tests/audit/collect_task09.py "$env:TEMP/crm_orders_test_4kiffg74"
```

Collector reruns build/units and copies only evidence allowlisted above. The
retained MariaDB folders are isolated; never aim cleanup at XAMPP's real data.
Earlier development attempts exposed fixture/selector/logging errors that were
corrected within Member3 tests. Only the completed final run is counted here.
