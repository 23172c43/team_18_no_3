# TASK 06 — Member 3 Pre-PR Audit

Audit date: 2026-12-12, Asia/Ho_Chi_Minh. Repository `23172c43/team_18_no_3`,
branch `feature/orders-profile`. Starting HEAD was
`20995eb160e0cdc2bce84486337118940108f4ab`; origin/main was
`8a275a7e0fd703c1de7b1fc9d7e453d024c16e54`, confirmed again after tests.

**Conclusion: BLOCKED for complete integration/deployment acceptance.** Member3's
code and automated suites pass after the fixes below. Real login/me and production
GD/upload-serving configuration still require the team lead. This audit does not
create a PR or merge/rebase main. No other member's production files were changed.

## Scope and Git

At start, the worktree was clean and matched origin/feature/orders-profile:
22 commits ahead / 4 behind main, 45 changed files from the merge base. With the
two TASK 06 commits this becomes **24 ahead / 4 behind**, **50 changed files**:
20 assigned production files and 30 tests/documentation files. Detailed inventory
and the implementation commit list are appended below.

Both sides' changed-file sets were compared against their common ancestor. Their
intersection is empty: **no current same-file merge conflicts were identified**.
This is a path-level conflict analysis plus a tested source overlay, not an actual
merge or a guarantee about future main commits. Integration-sensitive owned files
are App/main, index.css, MainLayout, userApi, OrderListPage and OrderFormPage; keep
their APIs/props coordinated with Auth and shared component owners.

The four main-only commits are `f0bf3ee`, `f03c43f`, `eb2299e`, `8a275a7`.
They implement helpers/shared components/import CSV template, then fix StepBar's
closing brace and the helper's transaction requirement/MAX suffix calculation.
Their six changed files are:

```text
final-api/app/common/helpers.php
final-api/web/import_template.csv
frontend/src/components/common/ConfirmDialog.jsx
frontend/src/components/common/ImageModal.jsx
frontend/src/components/common/Pagination.jsx
frontend/src/components/common/StepBar.jsx
```

## Fixes within Member3 scope

1. **Confirmed currency precision bug, fixed in `799af2c`.** Before:
   `formatCurrency('9007199254740993')` rendered `9.007.199.254.740.992 ₫`.
   Integer strings now go directly through BigInt/Intl and render the exact
   `9.007.199.254.740.993 ₫`, including signed/trimmed inputs. Regression tests
   cover the odd values that Number cannot represent. Existing number/decimal
   inputs retain their previous behavior. Orders/Dashboard had their own BigInt
   guards already; this fixes the shared utility for other consumers as well.
2. **Confirmed stale Foundation test contracts, fixed.** The old route suite failed
   immediately on Dashboard/Profile/Orders GET calls after those pages replaced
   placeholders. Read-only fixtures now match the actual contracts; session expiry
   is triggered explicitly rather than accidentally during initial form loading.
   No production authentication mock was added.
3. **Confirmed harness assumptions exposed by isolated integration, fixed.** The
   Orders test accepts both legitimate page-size labels (fallback/shared). The
   Foundation integration fixture resolves the app's real optimized React URL,
   avoiding a second React instance when Vite uses an isolated cache. Orders'
   concurrency probe cross-checks the live InnoDB monitor when transaction metadata
   omits a waiter; it still requires two distinct LOCK WAIT transactions and two
   unique order codes. Python audit output uses UTF-8. No application behavior was
   changed to hide a failing test.
4. Updated only an obsolete comment in Orders save: main now uses MAX suffix, but
   its overflow behavior still differs. The local allocator and user-row lock are
   preserved; no code-generation algorithm was switched during this audit.

## Tests executed

PHP 8.2.12, MariaDB 10.4.32, Node 26.13.0, Vite 6.4.6 and headless Chromium.
No dependency was added. Counts are leaf test cases, excluding Node wrapper tests;
repeated runs are not added to the totals.

| Suite | PASS | FAIL | Evidence |
|---|---:|---:|---|
| SQL audit/metadata/seed/fixtures/runtime probes | 7 | 0 | 78 SQL assertions, 55/55 fields/types/defaults; failed seed imports atomic; bad verification expectation rejected; CLI helpers return HTTP 404; default GD-disabled upload fails closed |
| Orders real HTTP/SQL | 16 | 0 | Ownership, roles, injection/literal LIKE, amounts/status/conversion, rollback, max suffix/exhaustion, actual concurrent empty-tenant creation |
| Dashboard real HTTP/SQL | 9 | 0 | Tenant scope, Vietnam day/calendar boundaries, latest activity, NULL, full summary vs LIMIT 10, odd aggregate beyond JS safe integer |
| Profile real HTTP/SQL/security | 17 | 0 | File type/content/size/traversal/rollback/deletion, session sync, password rules/hash/rotation, stale-password concurrency, active-status recheck after lock wait |
| Format + Orders/Profile Axios units | 19 | 0 | 9 + 5 + 5 |
| Foundation + Orders + Dashboard + Profile browser fixtures | 38 | 0 | 10 + 12 + 7 + 9; all four widths; real main StepBar readiness now PASS |
| Orders + Dashboard + Profile real API browsers | 11 | 0 | 5 + 3 + 3, real CLI PHP sessions/SQL; Auth/me explicitly substituted |
| **Total automated cases** | **117** | **0** | SQL's 78 assertions are nested inside the SQL audit case, not counted twice |

Build passes in both the current worktree and isolated integration copy. PHP lint
passes for all **9** Member3 PHP files, including CLI fixtures/probe. Final browser
suites have no skipped StepBar tests and no unexpected page/console errors.
Deliberate 401/404/422/500 fixture resource messages are expected.

These passing cases do **not** mark the two external helper observations or the two
blocked integration checks below as passing.

### Safe main integration

`run_integration.py` copies tracked working sources plus audit scripts into a
unique TEMP directory and overlays the six **exact** main file contents. It never
checks out a branch, creates a Git worktree, merges, rebases or changes main. The
copy includes the audit's then-uncommitted fixes; its recorded starting HEAD is
20995eb. The tested currency fix's exact source is now committed as 799af2c. Later
changes are audit documentation/metadata capture and an Orders comment only.

An NTFS junction reads the existing node_modules installation; Vite build/output/
optimized cache paths stay in the temporary copy. The runner does not recursively
delete this retained copy (which contains that junction). Git inside browser tests
is used only for read-only `show` against the original metadata. Original source
and Git branch state are preserved except for the explicit Member3 fixes.

All nine integration groups exit 0: build, units, three HTTP suites, combined
browser fixtures, and three real API browser suites. The real Profile runner uses
a test-only Vite proxy for binary multipart/static images, while Orders/Dashboard
use their documented HTTP forwarding. Auth/me remains a fixture/test adapter;
this is not evidence of production login or production Apache serving.

Final artifacts on this host:

```text
C:/Users/Admin/AppData/Local/Temp/crm_member3_integration_45trt8w0/
  sources.json, results.json, build.log, units.log, *-http.log,
  browser-mock.log, *-browser-real.log, vite.log
C:/Users/Admin/AppData/Local/Temp/crm_orders_test_3yxanqcn/
  schema-verify.log, columns-55.json, main-helper-observations.json, http-*.log
Real Orders:    C:/Users/Admin/AppData/Local/Temp/crm_orders_test_tis_4yiq/
Real Dashboard: C:/Users/Admin/AppData/Local/Temp/crm_orders_test_j24cmgae/
Real Profile:   C:/Users/Admin/AppData/Local/Temp/crm_orders_test_4l9zmtyq/
```

The initial restricted TEMP build hit an esbuild filesystem access denial. The
successful full integration run used the approved unsandboxed test execution;
this changes no global configuration. Earlier failing logs are not the final
acceptance result. Temporary DB/server processes were closed by their runners.

## Contract/security findings

Reviewed all six modules against TASK_ASSIGNMENT, CONTRACT and the CRM DB/No1/
No5/No11–13 specifications and HTML. Production code has no hardcoded business
demo data. Core contracts remain consistent:

- Five tables and all 55 specified fields; DECIMAL money, numeric enum codes,
  nullable customer email/phone and per-tenant unique keys. Composite owner/customer
  FKs reject cross-tenant activity/order insertion. Seed imports into fresh DBs,
  rolls back when import stops or continues after a fault, and contains only demo
  credentials; all seed admin/user hashes actually verify.
- All owned business endpoints use session identity, reject Admin with 403 and
  anonymous/inactive/locked User with 401. Queries bind input; related records are
  owner-scoped. Wrong method/validation/missing record use 405/422/404. Fixture PHP
  guards were actually exercised through HTTP and return empty 404 responses.
- Money is whole-dong DECIMAL/integer strings at API boundaries. Statuses 1/2 are
  debt, 3 paid, 4 cancelled; cancelled revenue is excluded. Summary covers full
  filters, not a page. PHP arithmetic assumes 64-bit and rejects unsupported hosts.
- Orders validate writes nothing; commit recalculates money, locks owner/order/
  customer, verifies owner/status again, generates exactly six digits or rejects
  exhaustion, and atomically converts Leads. Delete does not revert conversion.
  Snapshot consistency for Orders assumes InnoDB's default REPEATABLE READ;
  Dashboard explicitly sets that isolation level. A deployment that changes the
  Orders session isolation to READ COMMITTED has not been tested.
- 17 routes and Public/Admin/User UX are covered. Backend permissions remain
  authoritative. Abort/sequence guards, 422 field errors, keyboard focus/menu/ESC,
  avatar fallback, responsive widths and exact links/query filters are exercised.
- Avatar data is validated and re-encoded, stored at the existing directory under
  random managed names, and rolled back/cleaned without deleting defaults/other
  users' files. Passwords use password_verify/Argon2id, stay out of responses and
  browser storage, and change under a user-row lock with session rotation.
  Browser API tests and private HTTP logs are not treated as production Auth tests.

### Blocking integration/deployment checks

| ID | Evidence / impact | Owner / required action |
|---|---|---|
| B1 — Auth login/me E2E BLOCKED | Both files on main still contain only TODO. Profile's correct AuthContext.refresh contract therefore cannot update a production header/session restore yet; real browser tests use an explicit me adapter. | Team lead: implement login/me with safe identity, status recheck and password_verify for both seed bcrypt and new user Argon2id hashes, then rerun real login → modules → reload/logout. Coordinate the login-time field/menu requirement from No1/No5; the current me contract exposes no login time. |
| B2 — production avatar runtime/serving BLOCKED | Normal C:/xampp/php/php.ini has GD=false. An actual valid PNG request on a private server with that unchanged config returns JSON 500 and leaves DB unchanged. Passing Profile tests instead enable the existing GD DLL per child process and set private upload_tmp_dir. Apache was not running during inspection; reviewed config has general PHP handlers, no verified dedicated avatar static policy. | Team lead/deployment owner: enable GD and writable temp/avatar paths; enforce static-only/no script execution/no listing/nosniff for uploads and verify the deployed vhost. Do not infer safety from the PHP dev server. TASK 05 TESTING.md contains configuration guidance. |

No Apache/XAMPP global settings were changed. No production database was contacted.

### Confirmed external findings, nonblocking for Member3's own allocator

**N1 — shared helper width contract FAIL (Member2).** In an isolated transaction,
set an owned existing order_code to DH999999, then call main's generateOrderCode.
Actual result: **DH1000000**; expected a six-digit code or explicit exhaustion
error. The helper pads to a minimum width without an upper bound. Reproduce with
the SQL audit runner and inspect main-helper-observations.json. Member3 Orders
does not call that helper, rejects exhaustion, and passed its own regression. Do
not replace the local allocator until helper contracts/empty-tenant serialization
are agreed and tested. Main's transaction/MAX fixes themselves pass the basic probe.

**N2 — shared random password policy FAIL (Member2/Admin reset).** No2 requires
a 10-character generated password with upper/lowercase letters and digits. Main's
generator samples an alphabet without guaranteeing classes. The final live probe
observed **28/100 generated passwords lacking any digit**; it prints counts only,
never the generated values. This is a randomized observation, not an assertion
that every future batch has that count. Guarantee classes and shuffle securely in
the helper; revalidate Admin reset when its API exists. Member3 Change Password
validates letters/digits and does not use this generator. No helper file was edited.

**N3 — protected return query limitation (team lead/Auth).** The Foundation run
records `history.state.usr.from` as `/orders/new` after expiry from
`/orders/new?customer_id=123`: ProtectedRoute stores pathname only. Lost search
state is demonstrated; actual post-login behavior is BLOCKED until login exists.
Preserve pathname+search in the Auth return contract. Activation/filter parameters
remain intact during normal authorized/public routing.

**N4 — coordination/documentation.** CONTRACT's money examples are numeric while
TASK 04 explicitly requires strings; Report/Customers consumers must preserve
them. Admin bcrypt confirmation supersedes the spec's ambiguous legacy wording.
TASK_ASSIGNMENT's reset flag after Admin reset conflicts with No2's clear-to-zero
rule. Legacy avatar filenames are intentionally retained until registration/batch/
Admin delete owners agree on a safe cleanup convention. Earlier task-specific
StepBar BLOCKED reports are historical; this audit supersedes them with PASS.

### Limits, not claimed PASS

Production Apache/static handler safety, real login/me/SMTP/reset/activation,
MySQL server (rather than MariaDB), and a different DB isolation configuration
were not accepted here. Shared-helper empty-tenant concurrency was not verified;
Member3's local Orders allocator concurrency was. Dashboard snapshot consistency
uses explicit REPEATABLE READ but no write was injected between its four reads.
The deployed webserver's reachability of test directories beyond tested PHP guards
still belongs to deployment review; do not publish test artifacts/credentials.

## Reproduce / pre-PR checklist

From repository root (XAMPP/Python already installed):

```powershell
python final-api/sql/tests/run_audit.py
$env:PLAYWRIGHT_MODULE='D:/NAM BON/SE/document-inteligence/.worktrees/issue-7/frontend/node_modules/playwright-core/index.mjs'
$env:CHROMIUM_EXECUTABLE="$env:LOCALAPPDATA/ms-playwright/chromium-1248/chrome-win64/chrome.exe"
python frontend/src/tests/audit/run_integration.py
```

Restricted Windows sessions may require permission to execute native tooling in
TEMP. These runners own their unique temporary data/processes and retain artifacts;
never recursively delete the integration copy while its node_modules junction exists.
Standalone module test commands remain in each task's TESTING.md.

- [x] Assigned files only; preserve author/history/uncommitted changes; no PR/merge/rebase/force push.
- [x] 55 fields, FK/UNIQUE/NULL/seed rollback and actual negative assertions verified.
- [x] Module tests, 17 routes, build and PHP lint pass.
- [x] Exact main shared components/helpers tried in a safe private source copy.
- [x] Currency regression fixed; stale/flaky harness assumptions corrected.
- [x] External findings have owner/evidence and were not silently repaired.
- [ ] Team lead accepts or resolves B1/B2 before complete system/deployment acceptance.
- [ ] Member2 reviews N1/N2 and coordinates the helper contract before adopting it.
- [ ] Coordinator authorizes PR creation after reviewing this audit.

Member3's changes are reviewable; full acceptance remains **BLOCKED** by the named
external dependencies. No new feature was implemented in TASK 06.

## Commit and file inventory

The following implementation commit list is relative to origin/main and ends at
the currency fix. The final TASK 06 test/report commit is the HEAD reported in the
completion message (`git log origin/main..HEAD` gives its concrete SHA as well).

```text
4fddad4 feat(db): define five-table CRM schema with tenant constraints
1a9b579 test(db): add demo seed and database foundation verification
e277bb4 fix(db): roll back failed demo imports and strengthen verification
dfb6ee7 feat(frontend): add CRM constants and Vietnam date utilities
eb4b052 feat(frontend): wire protected CRM routes and responsive shared layout
0833dd2 fix(frontend): restore mobile navigation focus on Escape
8b63d36 fix(frontend): style shared components and verify main integration
006e952 feat(orders): add scoped listing totals and form data queries
4d94276 feat(orders): validate and save orders with tenant locking
e7bc6f1 feat(orders): delete owned orders without reverting customers
ce5cffc test(orders): verify HTTP permissions rollback and concurrent creation
e1c21b7 feat(orders): add frontend API client for list and two-phase saves
2b79a36 feat(orders): build filterable paginated order list and deletion flow
3a95b07 feat(orders): add exact-money create and edit confirmation forms
22a6469 test(orders): cover frontend races validation and real PHP flows
f4f24bc feat(dashboard): add tenant-scoped reminder and debt summary API
0951431 feat(dashboard): render user reminders and exact debt totals
c92b454 test(dashboard): verify isolated SQL and browser reminder flows
098299c feat(profile): add secure account and avatar updates
8b447ab feat(profile): serialize password changes and rotate user sessions
4e10753 feat(profile): add account avatar and password forms
20995eb test(profile): cover isolated uploads password races and browser flows
799af2c fix(format): preserve exact large integer currency strings
HEAD test/report commit ? see completion SHA
```

| File | Classification |
|---|---|
| `final-api/api/dashboard/reminders.php` | Member3 production |
| `final-api/api/dashboard/tests/run_dashboard.py` | Member3 tests/docs |
| `final-api/api/orders/TESTING.md` | Member3 tests/docs |
| `final-api/api/orders/delete.php` | Member3 production |
| `final-api/api/orders/index.php` | Member3 production |
| `final-api/api/orders/save.php` | Member3 production |
| `final-api/api/orders/tests/fixture.php` | Member3 tests/docs |
| `final-api/api/orders/tests/run_orders.py` | Member3 tests/docs |
| `final-api/api/user/change_password.php` | Member3 production |
| `final-api/api/user/profile.php` | Member3 production |
| `final-api/api/user/tests/fixture.php` | Member3 tests/docs |
| `final-api/api/user/tests/run_profile.py` | Member3 tests/docs |
| `final-api/sql/TESTING.md` | Member3 tests/docs |
| `final-api/sql/schema.sql` | Member3 production |
| `final-api/sql/seed.sql` | Member3 production |
| `final-api/sql/tests/main_helpers_probe.php` | Member3 tests/docs |
| `final-api/sql/tests/run_audit.py` | Member3 tests/docs |
| `final-api/sql/verify.sql` | Member3 tests/docs |
| `frontend/src/App.jsx` | Member3 production |
| `frontend/src/api/orderApi.js` | Member3 production |
| `frontend/src/api/userApi.js` | Member3 production |
| `frontend/src/components/layout/MainLayout.jsx` | Member3 production |
| `frontend/src/index.css` | Member3 production |
| `frontend/src/main.jsx` | Member3 production |
| `frontend/src/pages/orders/OrderFormPage.jsx` | Member3 production |
| `frontend/src/pages/orders/OrderListPage.jsx` | Member3 production |
| `frontend/src/pages/user/ProfilePage.jsx` | Member3 production |
| `frontend/src/pages/user/UserHomePage.jsx` | Member3 production |
| `frontend/src/tests/audit/REPORT.md` | Member3 tests/docs |
| `frontend/src/tests/audit/run_integration.py` | Member3 tests/docs |
| `frontend/src/tests/audit/vite_isolated.mjs` | Member3 tests/docs |
| `frontend/src/tests/dashboard/TESTING.md` | Member3 tests/docs |
| `frontend/src/tests/dashboard/dashboard.browser.mjs` | Member3 tests/docs |
| `frontend/src/tests/dashboard/dashboard.real.browser.mjs` | Member3 tests/docs |
| `frontend/src/tests/dashboard/run_real.py` | Member3 tests/docs |
| `frontend/src/tests/member3-foundation.browser.mjs` | Member3 tests/docs |
| `frontend/src/tests/orders/TESTING.md` | Member3 tests/docs |
| `frontend/src/tests/orders/orderApi.test.mjs` | Member3 tests/docs |
| `frontend/src/tests/orders/orders.browser.mjs` | Member3 tests/docs |
| `frontend/src/tests/orders/orders.real.browser.mjs` | Member3 tests/docs |
| `frontend/src/tests/orders/run_real.py` | Member3 tests/docs |
| `frontend/src/tests/profile/TESTING.md` | Member3 tests/docs |
| `frontend/src/tests/profile/profile.browser.mjs` | Member3 tests/docs |
| `frontend/src/tests/profile/profile.real.browser.mjs` | Member3 tests/docs |
| `frontend/src/tests/profile/run_real.py` | Member3 tests/docs |
| `frontend/src/tests/profile/userApi.test.mjs` | Member3 tests/docs |
| `frontend/src/tests/profile/vite_real.mjs` | Member3 tests/docs |
| `frontend/src/utils/constants.js` | Member3 production |
| `frontend/src/utils/format.js` | Member3 production |
| `frontend/src/utils/format.test.js` | Member3 tests/docs |
