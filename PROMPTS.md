# AI Engineering & Correction Log (`PROMPTS.md`)

This log documents key design checkpoints, real mistakes or gaps caught during AI-assisted development of TrustVault, and the concrete fixes applied.

---

## 1. Vulnerable `multer@1.x` Dependency Caught During Install
- **What happened:** The initial `package.json` generated `multer@^1.4.5-lts.2` for multipart file upload parsing.
- **Why it was wrong:** `npm install` emitted a deprecation warning noting that `multer@1.x` carries known security vulnerabilities patched in `2.x`.
- **What we did:** Upgraded immediately to `multer@^2.0.0` (`2.5.0`), verified clean `npm install`, and re-ran TypeScript checks and the security test suite.

## 2. React `StrictMode` Double-Fetch Would Have Violated G5 ("Exactly One Entry")
- **What happened:** Standard React/Vite setups wrap `<App />` in `<React.StrictMode>`, which intentionally mounts components and runs `useEffect` twice in development mode.
- **Why it was wrong:** Document view components fetch `GET /api/documents/:id/view` inside `useEffect`, and the server writes a `view` audit entry per request. Double-invoking `useEffect` would emit two `view` audit entries when a user opens a document once in dev mode, violating G5's "writes exactly one entry" invariant.
- **What we did:** Removed `<StrictMode>` wrapper in `client/src/main.tsx` (with an explicit comment explaining why) and verified in `tests/security.test.ts` that each `view` and `download` request produces strictly 1 audit log entry.

## 3. Vitest Ignored `tests/` Because `vite.config.ts` Set `root: 'client'`
- **What happened:** On the first `npm test` run, `vitest run` searched `C:/TrustVault/client` and exited with `No test files found`.
- **Why it was wrong:** `vite.config.ts` overrides `root` to `client/` for the frontend build, and Vitest inherits `vite.config.ts` when no `vitest.config.ts` exists.
- **What we did:** Created a dedicated root `vitest.config.ts` (`include: ['tests/**/*.test.ts']`, `environment: 'node'`) so security integration tests run reliably from the repo root.

## 4. TypeScript Compilation Errors on Express v5 Router Params & `crypto.scrypt`
- **What happened:** `npm run typecheck` failed on:
  1. `server/security/crypto.ts`: `promisify(crypto.scrypt)` resolved to the 3-argument TypeScript overload and rejected the `{ N, r, p }` options argument.
  2. `server/routes/shares.ts`: Express v5's stricter `req.params` typing on nested routers (`mergeParams: true`) did not infer parent `:id` param.
- **What we did:** Replaced `promisify(crypto.scrypt)` with an explicit typed `scryptPromise` wrapper and explicitly typed `req.params` in `server/routes/shares.ts`, verifying `npm run typecheck` exits 0.

## 5. SQLite `transaction()` Lacked an In-Process Async Mutex for Concurrent Requests
- **What happened:** During the Phase 1 security audit of `server/db/sqlite.ts`, `SqliteAdapter.transaction()` executed `this.db.exec('BEGIN IMMEDIATE')` synchronously before `await fn(this)`.
- **Why it was wrong:** When multiple async requests hit `db.transaction(...)` concurrently (such as the 50-parallel-writes test in Phase 2), yielding at the first `await` inside `fn` allows the next request to call `BEGIN IMMEDIATE` on the same single `DatabaseSync` handle, throwing `cannot start a transaction within a transaction`.
- **What we did:** Added a promise-chain mutex (`txTail`) around `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK` in `server/db/sqlite.ts` and verified 50 parallel document uploads and views pass with a valid hash chain.

## 6. Magic-Byte Sniffer Matched `<script` Before `<svg` on Spoofed SVG Uploads
- **What happened:** In `tests/security.test.ts`, uploading `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>` with declared `image/png` failed the assertion expecting `image/svg+xml` because `sniffMimeType` returned `text/html`.
- **Why it was wrong:** In `server/security/mime.ts`, the `headText.includes('<script')` branch ran before `headText.startsWith('<svg')`. While both types were still coerced to `text/plain` on `/view`, the stored `mime_type` classification was inaccurate for SVG files.
- **What we did:** Reordered the `<svg` / XML-SVG check before the `<html` / `<script` check in `server/security/mime.ts` and re-ran `npm test` to confirm all assertions passed.

## 7. `client/src/App.tsx` Still Referenced `api.listAuditLogs` After Splitting Admin vs User Audit Routes
- **What happened:** When `server/routes/audit.ts` hardened `GET /api/audit` to admin-only and introduced `GET /api/audit/mine` for ordinary owners, `client/src/api.ts` replaced `listAuditLogs` with `listMyAuditLogs` and `listAdminAuditLogs`, causing `npm run typecheck` to fail on line 114 of `client/src/App.tsx`.
- **Why it was wrong:** Client callers were not updated in lockstep with the API client refactor before running `typecheck`.
- **What we did:** Updated `client/src/App.tsx` to route ordinary users to `api.listMyAuditLogs` and `/admin/audit` to `api.listAdminAuditLogs`, then rebuilt cleanly.

## 8. Windows Sandbox Socket Restriction (`EACCES`) During Supertest
- **What happened:** Running `vitest` inside the sandboxed terminal failed with `connect EACCES 127.0.0.1:<port>` because `supertest` binds and connects to an ephemeral loopback TCP socket, which the Windows sandbox blocks.
- **Why it was wrong:** Assuming loopback test suites can bind ports inside the network-restricted sandbox.
- **What we did:** Executed `npm test` and browser E2E verification with elevated sandbox bypass while keeping `typecheck` and `build` inside the sandbox.

## 9. `Shared With Me` Tab Did Not Re-Fetch When Switching Tabs (Caught in Browser E2E)
- **What happened:** During Playwright multi-user verification, Bob signed in before Alice shared a file. When Bob later clicked `Shared With Me`, `client/src/App.tsx` only called `refreshDocuments()` on initial login, not on route/tab switch, so Bob's new share did not appear until a page reload.
- **Why it was wrong:** Tab switches between `owned` and `shared` should synchronize with the authoritative server state so newly granted shares and revocations reflect immediately in the UI.
- **What we did:** Updated `useEffect` in `client/src/App.tsx` to depend on `route.kind` for `owned` and `shared` routes, rebuilt the client, and verified Bob sees Alice's share immediately upon switching to `Shared With Me`.

## 10. PostgreSQL `BIGINT`/`BIGSERIAL` Returned Strings Instead of Numbers & `zod`/`vitest` Audit Advisories
- **What happened:**
  1. During the PostgreSQL parity audit of `server/db/postgres.ts`, `pg` returns `BIGINT` / `BIGSERIAL` (`OID 20`) columns such as `audit_logs.seq` and `documents.size_bytes` as JavaScript strings by default, which would break strict `===` comparisons (`verification.brokenAtSeq === block.seq`) in `AuditTrailView.tsx`.
  2. `npm audit` flagged `zod <4.6.6` (High) in production dependencies and `vitest`/`tinypool` (Critical/Moderate) in devDependencies.
- **Why it was wrong:** Dialect type differences between SQLite integers and `pg` stringified `INT8` columns can cause silent UI or assertion mismatches when switching from local SQLite tests to production PostgreSQL.
- **What we did:** Added `types.setTypeParser(20, (val) => Number(val))` in `server/db/postgres.ts`, upgraded `zod` to `^4.6.7` and `vitest` to `^5.1.2` (`npm audit` and `npm audit --omit=dev` both now report 0 vulnerabilities), and verified `typecheck`, `test`, and `build` remain green.

## 11. Windows Node 22 `spawnSync('npx.cmd', ...)` Silent `EINVAL` in `scripts/run-pg-tests.mjs`
- **What happened:** Running `npm run test:pg` exited `1` with no Vitest output because `spawnSync('npx.cmd', ...)` on Windows Node 22 rejects `.cmd` wrappers without `shell: true`.
- **Why it was wrong:** Invoking `.cmd` shims via `spawnSync` fails cross-platform on modern Node.js.
- **What we did:** Updated `scripts/run-pg-tests.mjs` to invoke `process.execPath` directly on `node_modules/vitest/vitest.mjs` and surface `result.error`.

## 12. WCAG `label-content-name-mismatch` Caught by `axe-core` on Sidebar Nav Buttons
- **What happened:** `@axe-core/playwright` flagged a serious `label-content-name-mismatch` violation on the sidebar navigation buttons (`My Documents`, `Shared With Me`) in `client/src/App.tsx`.
- **Why it was wrong:** The buttons had `aria-label={item.label}` while also rendering visible text plus a numeric count pill (`"My Documents 1"`), causing the `aria-label` to omit part of the visible content.
- **What we did:** Replaced `aria-label` + `hidden lg:inline` with `sr-only lg:not-sr-only` on the label span and `aria-hidden="true"` on the decorative count badge, achieving 0 serious/critical `axe-core` violations across all tested screens and themes.

## 13. Sonner `richColors` Light-Mode Success Toast Failed WCAG AA Contrast (`4.25:1`)
- **What happened:** When `axe-core` audited the light-mode dashboard while a success toast was visible, it flagged `color-contrast` (`#008a2e` on `#ecfdf3` = `4.25:1 < 4.5:1`) on `div[data-title]` inside Sonner's default `richColors` success toast.
- **Why it was wrong:** Default library `richColors` styling in light mode was slightly below WCAG 2.1 AA contrast for 13px body text.
- **What we did:** Added explicit `toastOptions.classNames` (`!bg-emerald-50 !text-emerald-900` in light mode, `!bg-emerald-950 !text-emerald-100` in dark mode) in `client/src/App.tsx`, bringing contrast well above `7:1` in both themes.

## 14. Horizontal Hash-Chain Strip Flagged `scrollable-region-focusable` by `axe-core`
- **What happened:** When the linked-blocks hash-chain container overflowed horizontally on smaller widths, `axe-core` flagged `scrollable-region-focusable` on `AuditTrailView.tsx`.
- **Why it was wrong:** An `overflow-x-auto` container with no focusable children cannot be scrolled by keyboard-only users.
- **What we did:** Added `tabIndex={0}`, `role="region"`, and `aria-label="Recent audit hash-chain blocks"` on the container and tuned the visible block window to 5 recent blocks so desktop `1440px` frames the entire chain cleanly while narrower viewports remain keyboard-scrollable.

## 15. `ShareModal` Action Toolbar Crushed Grantee Name to Zero Width
- **What happened:** During `verify-ui.mjs`, `page.waitForSelector('text=Bob Martinez')` timed out because Playwright reported the `<span class="truncate">Bob Martinez</span>` element as hidden inside `ShareModal.tsx`.
- **Why it was wrong:** Putting the grantee info alongside 4 wide `shrink-0` controls (`Can view and download` select, `Change end date`, `Copy private link`, `Remove access`) in a single `sm:flex-row` inside `max-w-2xl` compressed the left `min-w-0` container to `0px`.
- **What we did:** Separated the grantee header (avatar, name, email, permission/expiry badges) onto the top row and the action toolbar onto a wrapped second row so grantee names never clip at any viewport width.

## 16. `1024px` Desktop Table Overflow & `320px` Hero Card Overlap
- **What happened:** Multi-viewport Playwright checks caught `scrollWidth=1050 > innerWidth=1024` on the desktop file table, label truncation on `320px` dashboard stat cards, and slight overlap between the 3-column vault card elements in `VaultHeroIllustration.tsx` at `320px`.
- **Why it was wrong:** The `1024px` viewport with an expanded `256px` sidebar leaves `720px` for the main column, which was exceeded by wide `"Shared with N people"` badges and `max-w-[280px]` filename widths.
- **What we did:** Compacted `1024px` (`lg`) table cell padding/badges (`Shared (N)`), removed `truncate` on `320px` stat card titles, scaled `VaultHeroIllustration` columns down at `<640px`, and re-verified `0` horizontal scroll across `320`, `390`, `768`, `1024`, `1440`, and `1920`.

## 17. Self-Hosted Hero Video Without `ffmpeg` & Dark Video Layer in Light Mode
- **What happened:** Playwright's `recordVideo` failed because `ffmpeg-win64.exe` was not installed, and later screenshot inspection of `landing-light-1440.png` showed the dark hero `<video>` dimming the light-mode lavender background when `.dark` was toggled via DOM attribute.
- **Why it was wrong:** Relying on an external `ffmpeg` binary fails in lean environments, and rendering dark media solely via React `theme === 'dark'` state misses external `.dark` class toggles.
- **What we did:** Recorded the seamless 4-second `1280x720` loop directly in headless Chrome using `canvas.captureStream(30)` + `MediaRecorder` (`client/public/hero-bg.webm`, `172.3 KB`), and added `hidden dark:block` on the hero video/poster elements.

## 18. Drifted Client Files Importing Non-Existent `./fileTypes` in WIP Commit `18cea5a`
- **What happened:** On resuming `jwt-otp`, `npm run typecheck` failed on `DocumentViewPage.tsx` and `UploadModal.tsx` with `Cannot find module './fileTypes'`.
- **Why it was wrong:** Nine client UI/HTML files in `18cea5a` had inadvertently reverted to pre-`c24c85e` snapshots instead of importing `../uiUtils` and `../copy`.
- **What we did:** Restored those nine files (`client/index.html`, `client/public/theme-init.js`, `main.tsx`, `index.css`, `AuditTrailView.tsx`, `DocumentViewPage.tsx`, `HeroCanvas.tsx`, `ShareModal.tsx`, `UploadModal.tsx`) from `c24c85e` while preserving `OtpVerifyForm.tsx`, `AuthScreen.tsx`, `api.ts`, and `copy.ts`.

## 19. Sonner `toast.info` Contrast Failure Caught by `axe-core` During OTP Flow
- **What happened:** `node scripts/verify-ui.mjs` failed `axe-core` WCAG AA `color-contrast` on `li[data-index="1"] > div[data-content=""] > div[data-title=""]` during the `Check your email` OTP screenshot.
- **Why it was wrong:** `App.tsx` had customized high-contrast classes only for `success` and `error` toasts, leaving `toast.info` with default `backdrop-blur` styling over the dark modal backdrop.
- **What we did:** Added opaque, high-contrast base `toast` and `info` class overrides for both light and dark themes in `client/src/App.tsx` and re-verified `0` axe-core violations.

## 20. `embedded-postgres` Shutdown Hang & Ephemeral Port in `scripts/run-pg-tests.mjs`
- **What happened:** `npm run test:pg` completed all 12 tests plus migrate/seed on PostgreSQL, then hung indefinitely during cleanup in `embedded.stop()`.
- **Why it was wrong:** On Windows, `embedded-postgres`'s `pg_ctl stop` and exit hooks can hold an open handle or collide on hardcoded port `55432`.
- **What we did:** Updated `scripts/run-pg-tests.mjs` to allocate a free OS port, cap `embedded.stop()` at a 5-second timeout with Windows temp-dir retry handling, and exit cleanly.

## 21. Anti-Enumeration Wording & Brevo `MAIL_FROM` Parsing Found During Audit
- **What happened:** Auditing `server/routes/auth.ts` and `server/services/mail.ts` showed wrong-code errors returned `'Invalid verification code'` while unknown-email verification returned `'Invalid or expired verification code'`, and Brevo `sender.email` could fail if `MAIL_FROM` used `"Name <email>"` format.
- **Why it was wrong:** Distinct error messages leak whether an email is registered on `/verify-email`, and Brevo's API requires a raw email address in `sender.email`.
- **What we did:** Unified `/verify-email` error wording to `'Invalid or expired verification code'`, added `parseSender()` in `mail.ts`, guarded `getTestMailOutbox()` outside `NODE_ENV=test`, and added explicit assertions in `tests/security.test.ts`.

---

## MY OWN NOTES

<!-- Fill in your own observations before submitting, for example:
- Architecture choices made with the AI (e.g., Vite + Express + SQLite/Postgres instead of a Next.js template) and tradeoffs you evaluated.
- Any stale-checkout, caching, or UI state confusion you caught while testing manually.
- Running SQLite-only tests locally before verifying against PostgreSQL (`docker-compose.yml` / Render) and what differences you observed.
- Live deployment findings from running `node scripts/smoke-live.mjs https://<your-app>.onrender.com`.
-->
