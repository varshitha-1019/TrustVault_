# TrustVault Security & Readiness Audit (`AUDIT_NOTES.md`)

Audited codebase in `C:\TrustVault` against the Phase 1–6 hardening, testing, UI, deployment, and documentation checklist.

---

## Phase 1: Security Hardening Audit

### 1. AuditLog Immutability & Database Protections
- **SQLite triggers (`BEFORE UPDATE`, `BEFORE DELETE`)**: **PASS** — `server/db/sqlite.ts:104-115` defines `prevent_audit_update` and `prevent_audit_delete`. (SQLite has no `TRUNCATE` statement.)
- **Postgres triggers (`BEFORE UPDATE`, `BEFORE DELETE`, `BEFORE TRUNCATE`)**: **PARTIAL** — `server/db/postgres.ts:142-151` defines `prevent_audit_update` and `prevent_audit_delete`, but is missing a `BEFORE TRUNCATE` statement-level trigger (`prevent_audit_truncate`).
- **Postgres `REVOKE UPDATE, DELETE, TRUNCATE` from app role**: **FAIL** — No SQL migration or README guidance exists to revoke `UPDATE, DELETE, TRUNCATE` on `audit_logs` from the application database role.
- **API immutability (`405` on non-GET `/api/audit*`)**: **PASS** — `server/routes/audit.ts:103-109` rejects non-GET/HEAD requests on `/api/audit*` with `405`.

### 2. Exactly-One Audit Row Per Action & Pre-Stream Logging
- **Transactional writes on mutations**: **PASS** — `signup`, `login`, `login_failed`, `logout` (`server/routes/auth.ts`), `upload`, `delete` (`server/routes/documents.ts`), and `share`, `share_updated`, `revoke` (`server/routes/shares.ts`) call `appendAuditEvent(tx, ...)` inside the same `db.transaction` as the state mutation.
- **Pre-stream logging on `view` / `download`**: **PASS** — `server/routes/documents.ts:298-313, 355-370` and `server/routes/shares.ts:416-431, 467-482` call `recordAuditEvent` before invoking `sendDocumentContent`. No middleware double-logs.

### 3. Hash Chain Serialization & Verification
- **Postgres serialization**: **PASS** — `server/db/postgres.ts:171` acquires `pg_advisory_xact_lock(72839104)`.
- **SQLite serialization under concurrent async calls**: **FAIL** — `server/db/sqlite.ts:142-157` executes `BEGIN IMMEDIATE` synchronously on a single `DatabaseSync` connection without an in-process async mutex. Under parallel requests (e.g., 50 concurrent writes), awaiting inside `fn(this)` allows a second request to call `BEGIN IMMEDIATE` on the same connection and throw `cannot start a transaction within a transaction`.
- **`GET /api/audit/verify` chain verification**: **PASS** — `server/routes/audit.ts:49-56` and `server/services/audit.ts:76-133` recompute the full SHA-256 chain, check sequence continuity, and report `brokenAtSeq`.

### 4. Authorization, Uniform 404s & Mass Assignment
- **Single `authorizeDocumentAccess` path across all doc/share/audit routes**: **FAIL** —
  - `server/routes/shares.ts:276-354` (`createShareTokenRouter`) uses a separate `resolveTokenAccess` helper instead of `authorizeDocumentAccess`.
  - `server/routes/audit.ts:58-80` queries `documents` directly instead of calling `authorizeDocumentAccess`.
- **Identical `404` for non-owner / non-shared / nonexistent / deleted**: **FAIL** — `server/routes/documents.ts`, `server/routes/shares.ts`, and `server/routes/audit.ts` currently return `403` when a document exists but is not owned/shared, leaking document existence vs `404` on nonexistent/deleted IDs. (Only `VIEW` user attempting `download` should return `403`.)
- **Admin access via `authorizeDocumentAccess`**: **PARTIAL** — `server/security/authz.ts:50-61` allows admin on `'manage'` capability, and `audit.ts` checks `user.role === 'admin'`.
- **Mass assignment rejection (`zod .strict()`)**: **FAIL** — `signupSchema`, `loginSchema` (`server/routes/auth.ts:20-29`), and `grantShareSchema` (`server/routes/shares.ts:17-20`) do not use `.strict()`, and `POST /api/documents` (`server/routes/documents.ts:158-220`) does not reject unexpected fields like `role` or `ownerId`.

### 5. Rate Limiting, Headers, CSRF, Cookies, Sniffing & Upload Cap
- **Login/signup rate limiting (per IP+email)**: **FAIL** — Not implemented.
- **Security headers**: **PARTIAL** — `server/app.ts:53-69` configures Helmet CSP and `nosniff` (`documents.ts:62`), but sets `frameguard: { action: 'sameorigin' }` instead of `DENY`, and does not explicitly enforce `Referrer-Policy: no-referrer`, `Permissions-Policy`, or explicit production HSTS configuration.
- **CSRF `X-Requested-With` + Origin check**: **PARTIAL** — `server/security/auth.ts:47-77` checks `Origin` when present, but does not require `X-Requested-With` on mutating API routes.
- **Cookie flags & session expiry**: **PASS** — `server/security/auth.ts:24-32, 114` sets `HttpOnly`, `SameSite=Lax`, `Secure` in production, and enforces `expires_at` + `revoked_at`.
- **Magic-byte MIME sniffing on upload**: **FAIL** — `server/routes/documents.ts:170` trusts client-supplied `file.mimetype` instead of inspecting magic bytes.
- **10MB cap with clean 413**: **FAIL** — `server/config.ts:31` defaults `maxUploadBytes` to `25 * 1024 * 1024` (25MB) instead of `10 * 1024 * 1024` (10MB). Error handler in `server/app.ts:115-124` returns `413` cleanly.
- **Filename sanitization**: **PASS** — `server/routes/documents.ts:27-31` sanitizes `path.basename`, special characters, and length.

### 6. Admin Audit Pagination, Filtering, CSV Export & Owner Audit Route
- **Admin `GET /api/audit` (admin-only, paginated, filter by action/user/date)**: **FAIL** — Currently `server/routes/audit.ts:10-47` allows non-admins at `GET /api/audit`, lacks pagination (`page`, `limit`, `total`), and lacks `user` and `from`/`to` date filters.
- **CSV export**: **FAIL** — Not implemented.
- **Owner-scoped `GET /api/documents/:id/audit`**: **FAIL** — Currently exposed at `GET /api/audit/document/:id` (`server/routes/audit.ts:58`) rather than `GET /api/documents/:id/audit`.

---

## Phase 2–5 Readiness Audit

- **Phase 2 (`tests/security.test.ts`)**: **PARTIAL** — Existing 8 tests pass, but need updates for uniform `404` anti-enumeration, `X-Requested-With` CSRF, rate limiting, magic-byte MIME sniffing, 10MB cap, 50-parallel-writes chain test, raw trigger-bypass tamper detection test, admin pagination/CSV export, and `GET /api/documents/:id/audit`.
- **Phase 3 (UI Overhaul)**: **FAIL** — Current UI (`client/src/App.tsx` and components) uses basic Tailwind without `framer-motion`, `sonner`, `#0A0B10` vault aesthetic, light/dark toggle, landing hero, skeleton loaders, drag-and-drop progress ring, animated lock/grants, dedicated `/documents/:id` & `/admin/audit` pages, CSV export, hash-chain visual, or responsive bottom-nav/sidebar + focus-trapped modals.
- **Phase 4 (Browser Verification)**: **FAIL** — No Playwright verification or `/docs/screenshots` captures exist yet.
- **Phase 5 (Deploy-Readiness)**: **PARTIAL** — `Dockerfile` and `render.yaml` exist, but `server/db/index.ts` does not fail-fast when `NODE_ENV=production` lacks `DATABASE_URL`, and no demo seed script exists for `admin` + `alice`/`bob`/`carol` with sample documents.
