# TrustVault Threat Model (`THREATS.md`)

This document maps the security threats evaluated for TrustVault to the server-side controls that neutralize them and the automated tests in [`tests/security.test.ts`](./tests/security.test.ts) that prove each defense works.

---

## Threat → Mitigation → Proving Test Matrix

| Threat | Mitigation | Proving Test (`tests/security.test.ts`) |
|---|---|---|
| **IDOR / Forced Browsing** | 128-bit UUIDv4 document IDs + `authorizeDocumentAccess` invoked on every `/api/documents/:id/*`, `/api/shares/token/:token*`, and `/audit` route | `G1: returns identical 404 bodies for non-owner/non-shared/nonexistent/deleted...` |
| **403 vs 404 Existence Leakage** | Non-owner, non-shared, nonexistent, and deleted documents all return the identical `404 { error: 'Document not found' }` body (`403` only when active `VIEW` user tries `/download`) | `G1: returns identical 404 bodies...` & `G2: revocation immediately terminates...` |
| **Stale Links & Tokens After Revoke** | Every access queries `revoked_at IS NULL` in real time; no pre-signed URLs; re-sharing issues a brand-new `share_token` so old revoked tokens remain permanently dead | `G2: revocation immediately terminates direct IDs, download links, and share tokens, and keeps old token dead on re-share` |
| **`view` → `download` Escalation** | Separate `/view` and `/download` capability checks in `authorizeDocumentAccess` & `authorizeShareTokenAccess`; `VIEW` user receives `403` on `/download` | `G3: enforces view vs download permission levels and prevents sharee self-escalation` |
| **Sharee → Owner Actions** | `manage` and `audit` capabilities allow only `doc.owner_id === user.id \|\| user.role === 'admin'`; sharees at any level get `404` on `/shares` and `DELETE` | `G3: ...prevents sharee self-escalation` & `G4: enforces owner/admin permissions...` |
| **HTTP / Proxy / ETag Caching** | `app.set('etag', false)`, `Cache-Control: no-store, no-cache, must-revalidate, private`, `Pragma: no-cache`, `Expires: 0` on all API & document responses | `G2` & `G3` + `sendDocumentContent` in `server/routes/documents.ts` |
| **Mass Assignment** | `zod` `.strict()` schemas on `signup`, `login`, `grantShare`, and `upload` reject unexpected fields (`role`, `ownerId`) with `400`; `role` is hardcoded `'user'` on signup | `rejects mass assignment, enforces session expiry/tampering/logout, and sets security headers` |
| **SQL Injection (SQLi)** | All queries across [`sqlite.ts`](./server/db/sqlite.ts) and [`postgres.ts`](./server/db/postgres.ts) use prepared/parameterized placeholders (`?` / `$N`), never string interpolation | Verified across all API queries + traversal/special-char tests |
| **XSS via Filename, Title, or Served Files** | React escapes rendered text; `sanitizeFilename` strips unsafe characters; `/view` coerces HTML/SVG/JS/XML to `text/plain; charset=utf-8` + `Content-Security-Policy: default-src 'none'; sandbox` + `X-Content-Type-Options: nosniff` | `extras: enforces 413 cap, magic-byte MIME sniffing, traversal sanitization, XSS neutralization...` |
| **Cross-Site Request Forgery (CSRF)** | `SameSite=Lax` cookies + `csrfGuard` requiring custom `X-Requested-With` header and matching `Origin` vs `Host` on all mutating `/api/*` routes | `extras: ...CSRF header, and rate limit` |
| **Session Fixation / Theft / Replay** | Fresh 256-bit `crypto.randomBytes(32)` token issued on every login/signup, stored only as SHA-256 hash in `sessions`, `HttpOnly` + `Secure` (prod), checked for `expires_at` and `revoked_at`, rotated/revoked on logout | `rejects mass assignment, enforces session expiry/tampering/logout, and sets security headers` |
| **Brute-Force Auth Attacks** | `createAuthRateLimiter` sliding-window limit per `(IP + email)` and aggregate `IP` on `/login` and `/signup` returning `429` + `scrypt` (`N=16384`) password hashing | `extras: ...and rate limit` |
| **User Enumeration** | Login runs dummy `scrypt` check (`DUMMY_PASSWORD_HASH`) for unknown emails to equalize timing and returns generic `Invalid email or password`; document probes return uniform `404` | `server/routes/auth.ts` + `G1` |
| **Audit Tampering (App & DB Level)** | `405 Method Not Allowed` on non-GET `/api/audit*`; `BEFORE UPDATE` / `BEFORE DELETE` (and Postgres `BEFORE TRUNCATE`) triggers; [`postgres-hardening.sql`](./server/db/postgres-hardening.sql) `REVOKE UPDATE, DELETE, TRUNCATE`; SHA-256 hash chain verified by `GET /api/audit/verify` | `G5: enforces exact-once logging, DB trigger immutability, tamper detection via /verify...` |
| **Audit Race Conditions** | SQLite in-process async mutex + `BEGIN IMMEDIATE`; Postgres `pg_advisory_xact_lock(72839104)` serialize hash-chain appends | `G5: ...and 50 parallel writes` |
| **TOCTOU (Time-of-Check to Time-of-Use)** | Mutations & audit writes share a single ACID transaction; `/view` and `/download` authorize and append audit entry synchronously before streaming bytes | `G2`, `G5` |
| **Malicious / Oversized Upload** | 10 MB cap (`413`), magic-byte MIME sniffing (`sniffMimeType` overrides spoofed headers), DB blob storage outside any webroot, `X-Frame-Options: DENY` | `extras: enforces 413 cap, magic-byte MIME sniffing...` |

---

## Honest Limitations

1. **Analog / Client-Side Capture on `VIEW` Access:** Once bytes are authorized and rendered on a `VIEW`-only user's screen, no web application can prevent OS screenshots, screen recording, or photographing the monitor. `VIEW` enforces server-side blocking of raw file download endpoints (`/download` → `403`) and removes download UI controls, not DRM over the user's display hardware.
2. **Database Superuser / Host-Root Compromise:** Database triggers and `REVOKE` statements stop the application role and ordinary SQL queries from altering `audit_logs`, but a database superuser or host root user can drop triggers or overwrite raw storage. TrustVault mitigates silent tampering via the SHA-256 hash chain (`GET /api/audit/verify` detects the first altered or missing `seq`), though an attacker with full DB control who rewrites the *entire* chain from `#1` onward would require an external anchor (e.g., periodic off-box hash anchoring) to detect.
3. **In-Memory Rate Limiter Scope:** `createAuthRateLimiter` tracks sliding windows per Node process. If TrustVault is scaled horizontally across multiple stateless replicas behind a load balancer, a shared store (e.g., Redis) or edge WAF rate limit should be added.
4. **CSV & Audit Pagination Limits:** Admin audit export caps single-shot CSV responses at `5,000` rows (applying CSV formula-injection escaping for `=`, `+`, `-`, `@` prefixes).
