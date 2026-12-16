# TASK 07 — Member 3 post-merge test compatibility

Base: `0958c9476d03c549b7c76b9bbe1769b9246072d6` (`origin/main`, fetched before
branch creation). Branch: `fix/member3-postmerge-tests`. Verified on 14 December
2026, Asia/Saigon, with PHP 8.2.12, MariaDB 10.4.32, Node and headless Chromium.
No production source, application database, global PHP config or dependencies changed.

## Exact pre-fix browser failures

Evidence: the post-merge run at
`%TEMP%/crm_member3_integration_nwiwc5s6/browser-mock.log` and
`dashboard-browser-real.log` (retained on the audit host).

- Foundation: `public routes render while session restoration is still pending`
  passed. `all route declarations render and new/import paths beat customer IDs`
  was cancelled when the parent route handler threw `Unexpected API call:
  /api/customers/index.php`. These eight siblings could not start:
  `protected routes wait for session restoration; business 401 expires the UI session`,
  `a real default-export page replaces the pending notice automatically`,
  `existing ProtectedRoute redirects anonymous and wrong-role users`,
  `admin navigation excludes user modules and profile`,
  `mobile menu, user dropdown, avatar fallback, focus and overflow`,
  `styles integrate actual member2 components from origin/main without merging`,
  `member2 StepBar source can be compiled for integration`, and
  `logout calls the existing contract and failure is not reported as server success`.
- Dashboard mocked suite: setup timed out waiting for the Login heading. The new
  Login page correctly redirected the restored User to Home before the adapter
  was installed; none of its seven child cases ran.
- Dashboard real suite: `user1 renders actual reminders/debt; destination filters
  retain query` was cancelled when the forwarding allowlist rejected the newly
  implemented `/api/customers/index.php`. `user2 receives its own real customer
  and debt despite user_id query` and `missing real session returns HTTP 401 and
  shared auth redirects to login` could not start.
- No test was skipped in that run. Cancelled/not-started cases were not passes.
  The StepBar compile guard existed but did not actually run because of the
  earlier Foundation failure.

## Changes

- Foundation models login's direct identity envelope, mutable me identity and
  logout success/failure. Added User/Admin login, reload and header coverage.
  Added real Customers list/edit/detail response shapes and validation errors.
  Detail routing checks the loaded customer's name, which is now the actual
  heading, rather than the obsolete placeholder title.
- Missing Foundation fixtures still fail via a recorded error and HTTP 501;
  they no longer throw out of the Playwright route callback and cancel siblings.
- Dashboard mock initializes on Register, which does not redirect a restored
  identity, before installing its Axios adapter. Customers fixtures enforce
  the actual 0/1 filter validation rather than fabricating successful records.
- Dashboard real forwarding allows Customers GET and copies its production PHP
  into the private document root. The original navigation assertions remain;
  this routing suite does not claim the Customers destination is healthy.
- The independent `postmerge.real.browser.mjs` requires real production
  login/me/logout, a private DB and a fresh browser context per case. It has no
  API interception, skip, todo, expected-failure inversion or relaxed assertions.
  A direct API contract case verifies `need_contact=true` returns 422 and `1`
  works. A separate user-flow regression requires the Dashboard destination to
  return 200. The login-return regression requires `customer_id` preservation
  and preselection. Password coverage checks avatar/header refresh, cookie
  rotation, stale-cookie 401, me/reload, logout, old-password rejection and login
  with the new password.
- Integration runner always executes the separate regression group and includes
  its exit code in the final result. Existing Orders/Profile assertions remain.
- The first run crossed Vietnam midnight and exposed Dashboard HTTP fixtures
  capturing TODAY at Python import time. They now calculate the Vietnam date
  in each case's setup. Counts, boundary and overdue-day assertions are unchanged.
  This prevents import-to-setup rollover; a midnight crossing inside a single
  case is still outside the clock-controlled coverage of this suite.

## Results

Counts below are leaf cases; Node parent wrappers are excluded.

| Group | PASS | FAIL | SKIP / cancelled |
|---|---:|---:|---:|
| Build | 1 | 0 | 0 |
| Format / Orders API / Profile API units | 19 | 0 | 0 |
| Foundation browser fixtures | 11 | 0 | 0 |
| Dashboard browser fixtures | 7 | 0 | 0 |
| Orders browser fixtures | 12 | 0 | 0 |
| Profile browser fixtures | 9 | 0 | 0 |
| Orders HTTP/SQL | 16 | 0 | 0 |
| Dashboard HTTP/SQL | 9 | 0 | 0 |
| Profile HTTP/SQL | 17 | 0 | 0 |
| Orders real API browser | 5 | 0 | 0 |
| Dashboard real API browser | 3 | 0 | 0 |
| Profile real API browser | 3 | 0 | 0 |
| Postmerge real Auth regressions | 2 | 2 | 0 |

Final full run: `%TEMP%/crm_member3_integration_g3frdix2/`.
Final Foundation/Dashboard rerun after envelope completion:
`%TEMP%/crm_member3_integration_3qg3jf4l/compatibility-final.log` (18 leaf cases,
20 including wrappers; zero failures/skips/cancellations).

The full runner intentionally exits **1**, because these application regressions
remain **FAIL**, not because the compatibility fixtures are broken:

1. **Member 2:** Dashboard → Customers sends `need_contact=true`; real HTTP 422
   fails the required HTTP 200 assertion. No response rewriting or bool coercion
   is performed by these tests.
2. **Team lead:** after login, `/orders/new?customer_id=1` returns to `/orders/new`;
   the required `?customer_id=1` assertion fails. No test repairs history/search.

The real password/session/header regression is **PASS**. Its HTTP/server artifacts
are at `%TEMP%/crm_orders_test_kk1c521i/`. This runner enables the existing GD DLL
only for its own child PHP processes. The earlier **FAIL** for uploads with
default GD-disabled PHP remains unresolved; it was not reclassified as PASS.
Deployed Apache/upload handler verification remains **BLOCKED**. This task
changes no server config and makes no new deployment claim.

## Reproduce

From repository root, with the existing XAMPP/Node/Python and browser tooling:

```powershell
$env:PYTHONDONTWRITEBYTECODE='1'
$env:PLAYWRIGHT_MODULE='D:/NAM BON/SE/document-inteligence/.worktrees/issue-7/frontend/node_modules/playwright-core/index.mjs'
$env:CHROMIUM_EXECUTABLE="$env:LOCALAPPDATA/ms-playwright/chromium-1248/chrome-win64/chrome.exe"
python frontend/src/tests/audit/run_integration.py
# Only the separate real Auth regressions:
python frontend/src/tests/audit/run_postmerge.py
```

The runners create unique TEMP databases/datadirs, copied document roots, private
session/upload directories and random ports. They stop only their own processes.
Do not recursively delete integration copies: node_modules is an NTFS junction
to the existing installation. Paths above are host-local retained evidence.

## Changed files

- `final-api/api/dashboard/tests/run_dashboard.py`
- `frontend/src/tests/member3-foundation.browser.mjs`
- `frontend/src/tests/dashboard/dashboard.browser.mjs`
- `frontend/src/tests/dashboard/dashboard.real.browser.mjs`
- `frontend/src/tests/dashboard/run_real.py`
- `frontend/src/tests/dashboard/TESTING.md`
- `frontend/src/tests/audit/run_integration.py`
- `frontend/src/tests/audit/run_postmerge.py` (new)
- `frontend/src/tests/audit/postmerge.real.browser.mjs` (new)
- `frontend/src/tests/audit/TASK07.md` (this report)

No PR or merge is authorized by this task. The commit SHA is reported separately
to avoid a self-referential commit hash in this file.
