# TASK 04 — Dashboard & Reminders

> Historical TASK 04 report below. For main `0958c947` and TASK 07, see
> [TASK07.md](../audit/TASK07.md). Auth/Customers are now implemented; their old
> TODO-based integration limits below are superseded by the new measured results.

Production changes are limited to `final-api/api/dashboard/reminders.php` and
`frontend/src/pages/user/UserHomePage.jsx`. Tests reuse TASK 02's isolated
environment and CLI session fixture without editing Orders/Auth/SQL/shared files.
No dependencies were added.

## Run

From the repository root, with the existing XAMPP installation:

```powershell
& C:/xampp/php/php.exe -l final-api/api/dashboard/reminders.php
python final-api/api/dashboard/tests/run_dashboard.py
```

The runner creates its own temporary MariaDB datadir, random ports, fresh databases,
copied PHP document root, `.env`, and session directory. It imports the committed
schema and seed into every fresh database. It stops only its own processes and
retains its temporary artifacts. It never uses the real `.env`, XAMPP database
service, or existing customer data. The `crm_orders_test_*` prefix comes from the
reused environment; these runs contain Dashboard tests.

From `frontend/`:

```powershell
npm.cmd run build
node --test src/utils/format.test.js

# Point to an existing playwright-core installation and Chromium; do not install
# app dependencies just for these tests. These paths were available on this host:
$env:PLAYWRIGHT_MODULE='D:/NAM BON/SE/document-inteligence/.worktrees/issue-7/frontend/node_modules/playwright-core/index.mjs'
$env:CHROMIUM_EXECUTABLE="$env:LOCALAPPDATA/ms-playwright/chromium-1248/chrome-win64/chrome.exe"

# Separate terminal for the mock-adapter browser tests:
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
# Test terminal:
node --test src/tests/dashboard/dashboard.browser.mjs

# Starts its own private PHP/MariaDB/Vite processes; no manual server needed:
python src/tests/dashboard/run_real.py
```

`CRM_TEST_URL` can override the mock suite's default `http://127.0.0.1:5173`.
Missing PHP/MariaDB/Playwright/Chromium is BLOCKED, never a passing test.

## Response and decisions

GET returns `{success:true,message:"",data:{summary,customers,orders}}`.
Summary counts, IDs, activity types and `overdue_days` are integers; activity type
can be NULL. All money fields (`unpaid_amount`, `total_amount`, `paid_amount`,
`remaining`) are whole-dong decimal **strings**, including `"0"`. This follows
TASK 04's explicit precision requirement; CONTRACT.md's numeric example needs
coordination with the team lead rather than an out-of-scope document edit.

With the committed seed, user1's actual summary is:

```json
{
  "need_contact_count": 2,
  "overdue_count": 2,
  "unpaid_order_count": 2,
  "unpaid_amount": "3500000"
}
```

Its customer IDs are `[1,2]`, latest activity types `[2,3]`, and debt order IDs
`[2,5]`. User2 gets customer `[5]`, activity type `5`, order `[8]`, and debt
`"1500000"`. The backend runner saves the full user1 data payload as
`dashboard-seed-user1.json` in its printed artifact directory.

- Auth uses the common helpers: anonymous/inactive/locked users get 401, admin
  gets 403, non-GET gets 405. Ownership comes from the session, ignoring query UID.
- A single Vietnam calendar boundary is calculated in PHP with an explicit
  `Asia/Ho_Chi_Minh` timezone. `< tomorrow 00:00:00` includes all of today and
  excludes NULL/tomorrow. Calendar date differences give overdue days.
- Four prepared reads run in one explicit REPEATABLE READ InnoDB transaction.
  Summary scans all matches; lists have LIMIT 10 and deterministic ID tie breaks.
  Correlated latest-activity lookup uses the same owner/customer and sorts by
  activity time then ID, so customers are never duplicated.
- Debt includes only statuses 1/2, joins on owner and customer ID, and computes
  subtraction/SUM in SQL DECIMAL. Frontend formats large strings with BigInt,
  without converting them to Number or doing floating-point money arithmetic.
- The page reuses shared CSS, date functions, constants, Axios interceptors and
  MainLayout; module-local inline layout styles do not affect other components.
  AbortController and a request sequence guard prevent stale/unmounted updates.

## Executed checks

Validated on PHP 8.2.12, MariaDB 10.4.32, Node 26.13.0, Vite 6.4.6 and headless
Chromium. Count individual test cases below, excluding Node's parent wrapper tests.

| Group | PASS | FAIL | Coverage |
|---|---:|---:|---|
| Real Dashboard HTTP/SQL | 9 | 0 | 401/403/405, activation/lock and realtime lock, owner isolation, yesterday/today/tomorrow, 00:00/23:59:59, month/year differences, latest activity ties, NULL, empty, cancelled/paid exclusion, 14 contacts and 10,000 debt orders, stable ordering, generic 500 |
| Mock Axios + real React/Chromium | 7 | 0 | Envelope, request options, exact large VND, server overdue labels, escaped text, links/query, loading, stale/unmount, empty/error/retry, 401 redirect, ten-row caps, four viewport widths, keyboard focus |
| Real API + React/Chromium | 3 | 0 | User1 data and actual Customers/Orders filter navigation, user2 isolation, missing real session HTTP 401 and redirect |
| Existing format unit tests | 8 | 0 | Dates, invalid dates, timezones, currency, constants |
| Total individual cases | 27 | 0 | Build and PHP lint also passed |

The large SQL case checks the exact odd total `"9999999989989999"`, beyond the JS
safe integer range, while both response arrays remain capped at 10. The mock UI
also checks `"9999999989990001"` renders as `9.999.999.989.990.001 ₫`.
The backend is exercised with MySQL UTC and PHP `Pacific/Honolulu`, deliberately
different from Vietnam. Snapshot setup/order is checked statically and normal
transaction reads execute against InnoDB; concurrent writes between those four
reads were not injected/tested.

No PHP Warning/Fatal or application browser console/page errors were detected.
The generic-error case deliberately renames an activities table in its disposable
database and expects one handled SQL error in the server log. Deliberate browser
401 resource messages are excluded from application-console errors.

Mock screenshots are `%TEMP%/crm-dashboard-{1440,768,375,320}.png`.
At all widths the page fits; wide tables scroll within focusable regions. The
real runner saves `dashboard-real-user1.png` and PHP/MariaDB/Vite logs in its
printed temporary directory. Browser API forwarding changes only the HTTP
destination, preserving requests, cookies and real responses; the deployed Vite
proxy/Apache configuration is outside these tests.

## Integration findings

- No remaining blocking issue in the Dashboard scope.
- **Blocked integration check:** full login → session restore → Dashboard E2E.
  `api/auth/login.php` and `api/auth/me.php` remain TODO on this branch. Browser
  tests explicitly mock **only me**; the real suite uses CLI-generated PHP session
  cookies and the unmodified common authorization helpers. This is not acceptance
  of the login flow. The team lead must complete Auth and rerun integration.
- Member2 still needs to supply the real Customers destination pages and consume
  `need_contact=1`. Its route/query is tested; actual Customers filtering cannot
  be accepted while that module is a placeholder. Orders filtering already runs
  against real SQL in the browser test.
- At review, origin/main is `8a275a7` (merge of `eb2299e`); StepBar's missing closing
  brace is fixed there and helper code now requires a transaction before scoped
  code generation. Remote `fix/member-2` no longer exists (`ls-remote` returned no
  heads). The current branch's common StepBar remains a TODO; Dashboard does not
  depend on it. No merge/rebase was performed. Main's changed files do not overlap
  the two Dashboard production files. This does not assert that main itself was
  built or integrated.
- Team lead should align CONTRACT.md's money examples with the explicit string
  response required by TASK 04 and coordinate later main integration.

TASK 04 is PASS within its authorized scope; the cross-module integration limits
above remain explicit. TASK 05/Profile is not implemented in this task.
