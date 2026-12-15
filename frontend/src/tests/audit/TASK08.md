# TASK 08 — Member 3 revalidation after Core merge

Verified 14 December 2026 (Asia/Saigon), repository `23172c43/team_18_no_3`.
PR #7 remains the existing `fix/member3-postmerge-tests` → `main` PR.

## Git and scope

- Initial branch `main`, working tree clean (`git status --porcelain=v1` empty).
- `git fetch origin` confirmed main `0b80d09152549564fcd64757c35482b9de79fba3`.
- Original PR head: `ca81180d3b64e64437b714f13e1789a76102d226`.
- Normal merge: `07c45cdffa86032bb63c5076213f48421ef58561`, parents are the
  original PR head and the fetched main above; no conflicts, rebase or force push.
- Separate test commit: `9c3ba14` (full SHA available through Git).
- Both original PR head and main remain ancestors. The real Auth regression
  file is byte-for-byte unchanged from the original PR head.
- No production changes beyond the requested merge. Local fixes/additions touch
  only Member3 tests; this report is committed separately.
- PR must remain **Open / Draft**, without Ready-for-review or merge transitions.

## Results

Leaf cases only; Node parent wrappers are excluded. No skips/cancellations in
the final completed suites. Full runner must exit **1** while regressions fail.

| Group | PASS | FAIL | Status |
|---|---:|---:|---|
| Vite build | 1 | 0 | PASS |
| Format / Orders API / Profile + Registration API units | 20 | 0 | PASS |
| Foundation browser fixtures | 11 | 0 | PASS |
| Dashboard browser fixtures | 7 | 0 | PASS |
| Orders browser fixtures | 12 | 0 | PASS |
| Profile browser fixtures | 9 | 0 | PASS |
| Orders HTTP / SQL | 16 | 0 | PASS |
| Dashboard HTTP / SQL | 9 | 0 | PASS |
| Profile HTTP / SQL | 17 | 0 | PASS |
| Orders real API browser | 5 | 0 | PASS |
| Dashboard real API browser | 3 | 0 | PASS |
| Profile real API browser | 3 | 0 | PASS |
| Real Auth regressions | 2 | 2 | FAIL |
| New Core HTTP / SQL integration | 7 | 0 | PASS |
| SQL audit | 7 | 0 | PASS (external findings below remain FAIL) |
| PHP lint | 32 files | 0 | PASS |

Initial restricted execution was BLOCKED by esbuild access to TEMP. The approved
native-tool execution passed build. The first full run then found obsolete
Foundation/Dashboard headings and missing Core mount fixtures. Updated only those
tests: Register/Activate/Import use their implemented headings, Activate/Report
have read fixtures, and exact route/permission assertions remain. Added a unit
case proving Profile and Registration coexist in `userApi.js`, plus seven private
Core HTTP cases registered in the full runner. Neither known regression assertion
was weakened, skipped, inverted or intercepted.

## Core integration coverage and limits

| Flow | Executed evidence | Not covered by this task |
|---|---|---|
| Register | Real validate writes nothing; multipart commit with valid PNG; inactive DB status; duplicate 422; log-driver activation mail contains token URL | Full browser three-step submit, stale-registration replacement/races, SMTP delivery, hostile registration-upload matrix |
| Activate | Real token activation, token fields cleared, repeat/invalid 400, expired 410; resulting real login/me/Profile identity and avatar file serving | Browser activation business states beyond route fixture; concurrent activation; real email delivery |
| Forgot Password | Real validation 422, existing/unknown identical envelopes, reset flag/time persisted, same-session sixth request 429, original password still logs in | Full browser submit, Admin reset/actual password email, distributed throttling |
| Import CSV | Real preview has no DB writes; commit once; replay 400; clear preview; logout/switch User cannot consume previous preview; imported Lead appears in Orders picker and converts on order save | Browser upload/confirm business flow, duplicate update/skip matrix, size/encoding limits, concurrent import/rollback fault injection |
| Report | Real permissions 401/403, invalid/reversed/long/future ranges 422, other-tenant query ignored; Orders/CSV revenue/debt matches SQL; odd aggregate beyond JS safe integer remains exact in KPI/month/top-customer amounts | Browser charts/filter behavior beyond route mount; snapshot under concurrent writes, all 7 KPI formulas/period comparisons, chart rounding limits |

Core UI page mounting is exercised by Foundation with explicit fixtures. It is
not evidence that the five new Core business workflows passed browser E2E.
Existing real API module browsers partly use documented Auth fixtures; only the
separate Auth regression group and new Core HTTP group claim production Auth.

## Contracts

- `userApi.js` retains `register`, `activate`, `getProfile`, `updateProfile`, and
  `changePassword`. Registration validate/commit JSON/multipart and activation
  requests pass through shared Axios with credentials and multipart boundaries.
- Orders/Dashboard/Profile contracts remain passing: tenant ownership, DECIMAL
  integer strings, exact BigInt display, status/validation, session invalidation,
  avatar/header refresh, password rotation and stale-cookie rejection.
- New real chain: CSV → owned Customer → Orders picker → order creation → Lead
  conversion → Customer detail order list → Report SQL totals passes.
- Report returns small monetary values as JSON numbers and large totals as
  strings. Exact large sums pass; this mixed representation differs from the
  Member3 all-money-as-strings convention. Team lead should settle/document this
  alongside CONTRACT.md's numeric examples. Report chart series use Number for
  scaled plots; exact chart/percentage precision is not accepted by these tests.
- Real registration avatar filename flows through login/me/Profile and serves
  image bytes from the private PHP server. Profile's broader security matrix
  passes with GD enabled for child PHP only.

## Remaining FAIL / BLOCKED and owners

1. **FAIL — Member2:** Dashboard destination `/customers?need_contact=1` causes
   CustomerList to send `need_contact=true`; real API returns 422, expected 200.
   Coordinate the frontend/API boolean contract. Assertion remains unchanged.
2. **FAIL — team lead/Auth:** after anonymous access to
   `/orders/new?customer_id=1`, login returns to `/orders/new` with empty search.
   Preserve pathname + search in the protected return contract. Assertion remains
   unchanged; authenticated preselection coverage elsewhere still passes.
3. **FAIL — Member2/shared helpers, coordinate with team lead:** isolated SQL
   probe still produces `DH1000000` after `DH999999`, exceeding six digits. Also
   28/100 sampled random passwords lacked digits in this run. Sampling is evidence,
   not a deterministic future count. Member3 allocator is independent and passes
   its exhaustion/concurrency tests. No helper production code was changed.
4. **BLOCKED — deployment/team lead:** default XAMPP PHP has GD disabled; a valid
   Profile PNG fails closed with HTTP 500 and no DB change. Passing upload suites
   enable GD only for their private child processes. Actual Apache GD/upload
   handling and static-handler security remain unverified; no global config changed.
5. **NOT TESTED:** SMTP, Admin reset delivery, batch behavior, full Core browser
   business flows and the specific edge cases listed above. These are not PASS.

Overall: Member3 compatibility **PASS**; complete integration acceptance **FAIL**
because of two real regressions, with deployment checks **BLOCKED**.

## Isolation, evidence and reproduction

All DB suites create unique TEMP MariaDB datadirs/databases on random local ports,
copy production PHP into private document roots and use private sessions/uploads.
They do not read the application's `.env`, connect to its DB, send real email,
or alter XAMPP global configuration. They stop only their own processes.

Final integration evidence: `%TEMP%/crm_member3_integration_mfbqg9_3/` with
`sources.json`, `results.json`, build/unit/HTTP/browser/regression/Core logs.
Standalone Core evidence: `%TEMP%/crm_orders_test_oixxdlol/`.
SQL audit evidence: `%TEMP%/crm_orders_test_sw5tf24m/`, including helper observations.
Earlier fixture-failure evidence: `%TEMP%/crm_member3_integration_j90ks7ct/`.
All are retained host-local artifacts. Never recursively delete integration copies:
their node_modules junction points to the existing installation.

```powershell
$env:PYTHONDONTWRITEBYTECODE='1'
$env:PLAYWRIGHT_MODULE='D:/NAM BON/SE/document-inteligence/.worktrees/issue-7/frontend/node_modules/playwright-core/index.mjs'
$env:CHROMIUM_EXECUTABLE="$env:LOCALAPPDATA/ms-playwright/chromium-1248/chrome-win64/chrome.exe"
python frontend/src/tests/audit/run_integration.py  # exits 1: two real failures
python frontend/src/tests/audit/run_core.py         # exits 0
python final-api/sql/tests/run_audit.py             # inspect external observations
```

The final documentation commit SHA is reported separately to avoid embedding a
self-referential hash. Push uses the existing PR branch normally; no new PR or
main merge is performed.
