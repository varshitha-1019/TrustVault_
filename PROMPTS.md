# AI Engineering & Correction Log (`PROMPTS.md`)

This log documents key design checkpoints, mistakes or gaps caught during AI-assisted development of TrustVault, and the concrete fixes applied.

---

## 1. Vulnerable `multer@1.x` Dependency Caught During Install
- **What happened:** The initial `package.json` generated `multer@^1.4.5-lts.2` for multipart file upload parsing.
- **Why it was wrong:** `npm install` emitted a deprecation warning noting that `multer@1.x` carries known security vulnerabilities patched in `2.x`.
- **What we did:** Upgraded immediately to `multer@^2.0.0`, verified clean `npm install`, and re-ran TypeScript checks and the security test suite.

## 2. React `StrictMode` Double-Fetch Would Have Violated G5 ("Exactly One Entry")
- **What happened:** Standard React/Vite setups wrap `<App />` in `<React.StrictMode>`, which intentionally mounts components and runs `useEffect` twice in development mode.
- **Why it was wrong:** `DocumentViewerModal` fetches `GET /api/documents/:id/view` inside `useEffect`, and the server writes a `view` audit entry per request. Double-invoking `useEffect` would emit two `view` audit entries when a user opens a document once in dev mode, violating G5's "writes exactly one entry" invariant.
- **What we did:** Removed `<StrictMode>` wrapper in `client/src/main.tsx` (with an explicit comment explaining why) and verified in `tests/security.test.ts` that each `view` and `download` request produces strictly 1 audit log entry.

## 3. Vitest Ignored `tests/` Because `vite.config.ts` Set `root: 'client'`
- **What happened:** On the first `npm test` run, `vitest run` searched `C:/TrustVault/client` and exited with `No test files found`.
- **Why it was wrong:** `vite.config.ts` overrides `root` to `client/` for the frontend build, and Vitest inherits `vite.config.ts` when no `vitest.config.ts` exists.
- **What we did:** Created a dedicated root `vitest.config.ts` (`include: ['tests/**/*.test.ts']`, `environment: 'node'`) so security integration tests run reliably from the repo root.

## 4. TypeScript Compilation Errors on Express v5 Router Params & `crypto.scrypt`
- **What happened:** `npm run typecheck` failed on:
  1. `server/security/crypto.ts`: `promisify(crypto.scrypt)` resolved to the 3-argument TypeScript overload and rejected the `{ N, r, p }` options argument.
  2. `server/routes/shares.ts`: Express v5's stricter `req.params` typing on nested routers (`mergeParams: true`) did not infer parent `:id` param.
- **What we did:** Replaced `promisify(crypto.scrypt)` with an explicit typed `scryptPromise` helper and explicitly typed `req.params` in `server/routes/shares.ts`, verifying `npm run typecheck` exits 0.

## 5. Security Anti-Patterns Explicitly Rejected During Architecture Design
Before writing code, several common shortcuts that weaken guarantees G1–G5 were identified and rejected:
1. **Stateless JWTs rejected:** A JWT remains valid until `exp` even after logout or revocation unless paired with a server-side denylist. Replaced with opaque random tokens hashed (`SHA-256`) in a `sessions` table checked on every request.
2. **Static `/uploads` folder & pre-signed URLs rejected:** Serving files from a static Express folder or generating time-limited signed URLs breaks G1/G2 because access continues after revocation until link expiry. Replaced with `document_blobs` DB storage served exclusively through `authorizeDocumentAccess`.
3. **Inline HTML/SVG rendering on same origin rejected:** Returning user-uploaded `.html` or `.svg` with its original `Content-Type` allows Stored XSS inside the authenticated origin, letting an attacker script steal documents via `fetch()`. Replaced with `text/plain; charset=utf-8` coercion + `Content-Security-Policy: default-src 'none'; sandbox`.
4. **`ON DELETE CASCADE` on `audit_logs` rejected:** Hard-deleting a `documents` row with cascading foreign keys would erase who viewed/downloaded a confidential file before deletion. Replaced with soft-deleting metadata (`documents.deleted_at`) while immediately purging file bytes (`DELETE FROM document_blobs`) and retaining the complete audit trail.
5. **Unserialized hash-chain inserts rejected:** Concurrent requests reading `MAX(seq)` and inserting into `audit_logs` without write serialization could race and fork `prev_hash`. Fixed using `BEGIN IMMEDIATE` in SQLite and `pg_advisory_xact_lock` in PostgreSQL.

## 6. Windows Sandbox Socket Restriction (`EACCES`) During Supertest
- **What happened:** Running `vitest` inside the sandboxed terminal failed with `connect EACCES 127.0.0.1:<port>` because `supertest` binds and connects to an ephemeral loopback TCP socket, which the Windows sandbox blocks.
- **What we did:** Verified the full `tests/security.test.ts` suite outside the network-restricted sandbox (`BypassSandbox`) and observed all integration tests pass against real HTTP requests.
