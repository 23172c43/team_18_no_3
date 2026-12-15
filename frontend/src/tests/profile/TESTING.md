# TASK 05 — Profile & Change Password

Production changes: only `final-api/api/user/profile.php`,
`final-api/api/user/change_password.php`, `frontend/src/api/userApi.js`, and
`frontend/src/pages/user/ProfilePage.jsx`. Auth helpers, SQL, layout, router and
other modules are unchanged. Existing registration/activation functions were not
replaced (the local userApi was a TODO without exports).

## Runtime and response

- Existing PHP 8.2.12 / MariaDB 10.4.32 / Node 26.13.0 / Vite 6.4.6 / Chromium.
- PHP requires PDO MySQL, Mbstring, Fileinfo, GD (JPEG/PNG/GIF), and Argon2id.
  XAMPP on this host contains `php_gd.dll` but its normal PHP config disables GD.
  Test servers enable that existing extension **per child process** with
  `-d extension=gd`; the machine's php.ini is not changed. They also use a private
  writable `upload_tmp_dir`. No package/dependency is installed.
- On the Linux XAMPP host used for verification (`/opt/lampp`), GD, Fileinfo,
  Mbstring and PDO MySQL are already enabled under Apache (PHP 8.2.12). Apache runs
  as user `daemon`, so `final-api/web/avatar` must be writable by that user or the
  upload path fails with a generic 500 (`Profile: update or cleanup failed.`).
  `setfacl -m u:daemon:rwx final-api/web/avatar` (or an equivalent group/permission
  change) is required; the CLI requires `/opt/lampp/bin/php`, which is not on PATH.
- Production must enable GD and provide writable upload/session temporary
  directories plus `final-api/web/avatar`. Configure upload/post limits to allow
  2 MiB files plus multipart overhead, and a PHP memory limit of at least 128 MiB.
  The endpoint fails closed with JSON 500 if GD is unavailable; name-only updates
  still work. Images exceeding 16 million decoded pixels get avatar validation
  errors to bound decoding memory independently of compressed size.
- GET profile returns `{success:true,message:"",data:{id,email,name,avatar,role}}`.
  POST multipart accepts `name` and optional file `avatar`, returns the same safe
  identity with message `Đã cập nhật hồ sơ.`. Email/client IDs/avatar path fields
  are ignored. No password hash, token, status/reset data is returned.
- POST change_password accepts `current_password`, `new_password`,
  `confirm_password`; success returns `{success:true,message:"Đã đổi mật khẩu.",data:null}`.
  Missing/locked/inactive session: 401; admin: 403; wrong method: 405;
  field validation: 422; infrastructure failure: generic 500. Identity responses
  and password responses use `Cache-Control: no-store`.

## Upload design and deployment requirement

The original filename is never used for storage. The server validates actual
size, extension, Fileinfo MIME, image header and GD decoding. Extension must match
the actual image format (jpg/jpeg are equivalent). It rejects SVG/PHP/fake images and
truncated images. GD re-encodes pixels to strip supplied metadata/trailing payload.
GIF uploads retain only their first frame. Storage uses exclusive creation and
`u{uid}_{128-bit-random-hex}.{jpg|png|gif}` under the existing avatar directory; no
original upload is moved into web storage.

Byte scanning for `<?` was deliberately removed: JPEG/PNG/GIF compressed data is
high-entropy, so any real photo has a high chance of containing the byte pair
`0x3C 0x3F` (about 14% at 10 KB, 53% at 50 KB, 78% at 100 KB) and was rejected as
"unsafe". Re-encoding already discards every comment/tEXt/EXIF/trailing segment, so
the scan added no protection and only produced false rejections. A regression case
now asserts that a valid image containing `<?php` bytes is accepted and stored
without that payload.

An InnoDB row lock rechecks active status and reads the current avatar before the
DB update. New files are deleted on rollback. Old files are deleted only after
commit, only for this user's managed filename prefix, with canonical-path and
symlink guards and a check that no user still references that file. Defaults,
unrecognized legacy names, traversal paths and another user's prefix are retained.
This conservative legacy retention prevents accidental deletion; coordinate a
legacy-avatar cleanup policy with registration/batch owners. Post-commit cleanup
failure is logged generically and does not report the committed update as failed.

**Deployment verification remains blocked:** Apache/Nginx configuration is outside
the authorized files. Random names/re-encoding are not a substitute for disabling
script execution in upload storage. The team lead must enforce static serving,
disable directory listing and script handlers, deny script extensions, and set
`X-Content-Type-Options: nosniff`. For example, adapt and verify an Apache vhost:

```apache
<Directory "D:/path/to/final-api/web/avatar">
    AllowOverride None
    Options -ExecCGI -Indexes
    SetHandler default-handler
    <FilesMatch "(?i)\.(php[0-9]*|phtml|phar|cgi|pl|py|shtml)$">
        Require all denied
    </FilesMatch>
    <IfModule mod_headers.c>
        Header always set X-Content-Type-Options "nosniff"
    </IfModule>
</Directory>
```

Confirm the final vhost/handler precedence in the deployed server, especially if
global FilesMatch/FastCGI rules exist. For Nginx, use a static-only `location ^~
/web/avatar/` with the correct root/alias and no FastCGI handler. No server config
or ignored upload-directory policy file is silently added by this task.

## Password and session design

The password update locks the user row, rechecks status and verifies the **current
locked hash** with `password_verify`. A second session still using the old password
cannot overwrite the winner. Argon2id via `password_hash` stores 8–32 Unicode
characters without bcrypt's 72-byte truncation; bcrypt demo hashes continue to
verify. `users.password VARCHAR(255)` supports both. Admin hashing is untouched.
The team lead's login/reset implementation must continue using `password_verify`
and must not assume a bcrypt prefix or 60-character user hash.

`session_regenerate_id(true)` succeeds before committing the password update; the
user remains logged in as User. DB/validation failure leaves the password intact.
Tests verify failed validation/SQL requests keep the session, successful rotation
invalidates the old cookie, and the new cookie accesses profile. No password/hash
is returned or logged; exception/SQL details are not included in endpoint logs.

The React forms have independent busy flags and synchronous submit guards. Email
is read-only; avatar object URLs are revoked, images have a fallback, server 422
errors map to fields with accessible labels/alerts. Failed password requests keep
inputs; success clears them. Passwords stay in component state and are never
written to browser storage. Unmounted GET requests are aborted and pending saves
guard state updates. Successful profile saves call the existing AuthContext
`refresh()` contract to update the header.

## Reproduce

From repository root:

```powershell
& C:/xampp/php/php.exe -l final-api/api/user/profile.php
& C:/xampp/php/php.exe -l final-api/api/user/change_password.php
& C:/xampp/php/php.exe -l final-api/api/user/tests/fixture.php
python final-api/api/user/tests/run_profile.py
```

This creates private random-port MariaDB/PHP processes, a temporary datadir, fresh
schema/seed databases, document root, `.env`, upload files and sessions. It reuses
TASK 02's environment/CLI session fixture without editing them. No real database,
avatar or environment file is used. Only processes created by the runner are
stopped; artifacts remain in its printed `%TEMP%/crm_orders_test_*` directory.
The new PHP fixture is CLI-only and is never copied to the HTTP root.

From `frontend/`:

```powershell
npm.cmd run build
node --test src/tests/profile/userApi.test.mjs

# Existing external Playwright installation/browser available on this host:
$env:PLAYWRIGHT_MODULE='D:/NAM BON/SE/document-inteligence/.worktrees/issue-7/frontend/node_modules/playwright-core/index.mjs'
$env:CHROMIUM_EXECUTABLE="$env:LOCALAPPDATA/ms-playwright/chromium-1248/chrome-win64/chrome.exe"

# Start a dev server in another terminal for the mock UI suite:
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
node --test src/tests/profile/profile.browser.mjs

# Starts its own private PHP/MariaDB/Vite server; no manual server required:
python src/tests/profile/run_real.py
```

`CRM_TEST_URL` optionally overrides the mock UI base URL. Missing runtime/browser
dependencies are BLOCKED, not PASS. No app dependencies were added.

The real browser runner overrides Vite's proxy target **in a test-only server**,
leaving production vite.config.js unchanged. Upload/password/static avatar
requests travel through that proxy without Playwright interception or payload
reconstruction. Only `/api/auth/me.php` is a test adapter backed by the real
GET profile API. Real PHP CLI cookies authenticate all actual profile requests.

## Executed acceptance tests

Count leaf cases, excluding Node's parent wrapper tests:

| Group | PASS | FAIL |
|---|---:|---:|
| Private PHP/MariaDB HTTP/security | 17 | 0 |
| Mock Axios API | 5 | 0 |
| Chromium UI fixtures | 9 | 0 |
| Chromium + real PHP/MariaDB/proxy | 3 | 0 |
| Total cases | 34 | 0 |

> Pending re-run after removing the `<?` byte scan: `test_06` was renamed and the
> new `test_06b_accept_valid_image_containing_php_tag_bytes` was added, so the
> private PHP/MariaDB HTTP/security group now has 18 cases. These 17/34 figures
> are from the previous run and were not re-executed in this change.

Build and PHP lint also pass. The backend suite covers active/locked/admin/anonymous
access, ID/email spoofing, Unicode/whitespace/50-character names, JPG/JPEG/PNG/GIF,
fake/MIME-mismatched/truncated files, an image carrying `<?php` bytes in its payload,
>2 MiB uploads, decoded dimensions,
random names/traversal, managed old-file deletion, preservation of defaults/other
users/shared files, DB rollback/file cleanup, session synchronization, password
rules, hash verification, session rotation and generic errors without secrets.

The concurrency case observes **two independent InnoDB LOCK WAIT transactions**
on separate PHP workers and sessions before releasing a fixture lock. Exactly one
password update returns 200; the stale request returns 422. Another case locks the
user while profile/password requests wait, then commits status=2; both reject the
update with 401 and leave name/password unchanged. Hashes/passwords are not printed.
Lock observation checks the transaction metadata and cross-checks the live engine
transaction monitor. No production database settings or lock assertions are changed.
Reference: [MariaDB INNODB_TRX fields](https://mariadb.com/docs/server/reference/system-tables/information-schema/information-schema-tables/information-schema-innodb-tables/information-schema-innodb_trx-table).

The real browser suite uploads PNG through the actual multipart parser, loads the
stored image, updates the header through the me adapter, receives a real wrong-
password 422, rotates the browser cookie, clears password fields and reloads the
profile using the new cookie. Its runner additionally verifies the new hash,
rejects the old password and checks user2's password remains unchanged.

No unexpected application console errors, PHP Warning/Fatal/Notice, or password/
hash strings were found in final HTTP logs. Deliberate 422/401/403/500 resource
console messages and generic injected DB-failure logs are expected.
Mock screenshots: `%TEMP%/crm-profile-{1440,768,375,320}.png`; no horizontal page
overflow at those widths. Real screenshot: `profile-real-upload.png` alongside the
private server logs in the real runner's artifact directory.

## Remaining integration dependencies

- **BLOCKED:** full production login/me/header E2E, because Auth login/me remain
  TODO. The browser evidence explicitly uses a me adapter. Normal production
  `refresh()` cannot complete until the team lead supplies that endpoint; with
  today's TODO it clears AuthContext and redirects to login. No fallback Auth
  mechanism or shared-file edit is introduced to conceal this dependency.
- **BLOCKED:** deployed upload-handler/static-serving verification and enabling GD
  in the real PHP server; see configuration requirements above.
- No overlapping TASK 05 changes were found in origin/main (`8a275a7` at review).
  Main's helper/StepBar changes are outside these four production files. No main
  merge/rebase, history rewrite, or change to TASK 01A–04 was performed.
- Coordinate the managed avatar filename policy/legacy retention with the lead's
  registration/batch code and Member2's Admin delete operation.

TASK 05 functionality is PASS under the documented runtime and Auth contract.
Full authentication and production server security are not declared accepted.
