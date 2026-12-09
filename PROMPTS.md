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

---

## Your Notes & Manual Test Observations

<!-- Add any prompts, manual security test discoveries, or deployment issues you resolved before final submission below. -->
