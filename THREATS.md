# TrustVault Threat Model (`THREATS.md`)

This document enumerates the attack vectors considered while designing and implementing TrustVault, how each threat is blocked server-side, and which automated tests in [`tests/security.test.ts`](./tests/security.test.ts) prove the mitigation holds.

---

## Summary Matrix

| ID | Threat / Attack Vector | Guarantee | Primary Defense | Proving Test |
|---|---|---|---|---|
| T1 | Insecure Direct Object Reference (IDOR) / ID guessing | G1 | UUIDv4 IDs + `authorizeDocumentAccess` on every endpoint | `G1: enforces private-by-default and blocks all unauthorized access...` |
| T2 | Unauthenticated or forged session access | G1 | Server-side opaque sessions (`sha256` token hash in DB), `HttpOnly` cookie, `requireAuth` | `prevents privilege escalation... and revokes sessions server-side` |
| T3 | Post-revocation access via old URL, download link, or share token | G2 | Authoritative `revoked_at IS NULL` check per request + fresh token on re-share + `no-store` / no ETag | `G2: revocation immediately terminates direct ID access, download links, and share tokens` |
| T4 | Share-token hijacking by another logged-in user | G1, G2 | Share tokens bound to `grantee_user_id` and verified against `req.user.id` | `G2: revocation immediately terminates...` (Charlie hijacking Bob's token) |
| T5 | View-only user downloading or upgrading own permission | G3 | Distinct `/view` vs `/download` capability checks + owner-only `/shares` | `G3: enforces view vs download permission levels strictly on the server` |
| T6 | Non-owner managing, sharing, revoking, or deleting someone else's file | G4 | `authorizeDocumentAccess(..., 'manage')` enforces `doc.owner_id === user.id \|\| user.role === 'admin'` | `G4: restricts share, revoke, delete, and document audit log to owner (or admin)` |
| T7 | Privilege escalation via signup mass assignment | G1, G4 | Public `/api/auth/signup` ignores client `role` and hardcodes `'user'` | `prevents privilege escalation on signup...` |
| T8 | Audit trail tampering, truncation, or gap creation | G5 | Hash-chained SHA-256 ledger (`prev_hash` -> `entry_hash`), serialized transactions, DB `BEFORE UPDATE`/`DELETE` triggers, `405` on mutations | `G5: records complete, exact-once, append-only hash-chained audit trail` |
| T9 | Erasing audit history by deleting a document | G5 | Soft-delete metadata (`deleted_at`), hard-delete `document_blobs`, no `ON DELETE CASCADE` on `audit_logs` | `G4: restricts share, revoke, delete...` (`ownerAuditAfterDelete`) |
| T10 | Stored XSS via uploaded `.html` / `.svg` / `.js` viewed inline | G1, G3 | Inline `/view` coerces active script MIME types to `text/plain; charset=utf-8` + `Content-Security-Policy: default-src 'none'; sandbox` + `X-Content-Type-Options: nosniff` | `neutralizes stored XSS on inline view...` |
| T11 | Cross-Site Request Forgery (CSRF) | G1–G4 | `SameSite=Lax` cookie + `csrfOriginGuard` rejecting mismatched `Origin` headers on state mutations | `neutralizes stored XSS on inline view and blocks cross-origin state mutations` |
| T12 | Path traversal via crafted upload filenames | G1 | Files stored in `document_blobs` DB table (never raw filesystem paths); `sanitizeFilename` strips path segments and control characters | `sanitizes traversal filenames, logs failed logins, and enforces admin-only global trail` |

---

## Detailed Threat Analysis & Mitigations

### T1 — IDOR & URL / Document ID Guessing (G1)
- **Attack:** An ordinary authenticated user guesses or enumerates a document UUID and directly requests `GET /api/documents/:id`, `GET /api/documents/:id/view`, `GET /api/documents/:id/download`, or `GET /api/audit/document/:id`.
- **Mitigation:**
  - Documents use 128-bit random UUIDv4 identifiers (`crypto.randomUUID()`), preventing sequential enumeration.
  - Every route delegates to [`authorizeDocumentAccess`](./server/security/authz.ts), which queries `documents` (`deleted_at IS NULL`) and `document_shares` (`revoked_at IS NULL`) on the server for `req.user.id`.
  - Newly uploaded documents have zero `document_shares` rows and are private by default.
  - Unauthorized requests return `403 Forbidden` (without leaking document title, owner, or bytes) and record an `access_denied` audit event.

### T2 — Session Hijacking, Forgery & Logout Replay (G1)
- **Attack:** Forging client-side state, reading cookies via XSS, or replaying a captured session cookie after the user clicked "Sign Out".
- **Mitigation:**
  - Passwords are hashed using `crypto.scrypt` (`N=16384, r=8, p=1`) with a unique 16-byte random salt and verified with `crypto.timingSafeEqual` ([`server/security/crypto.ts`](./server/security/crypto.ts)).
  - Unknown emails run a dummy scrypt verification to prevent timing-based user enumeration.
  - Sessions use 256-bit random opaque tokens stored **only as SHA-256 digests** in the `sessions` table and delivered via `HttpOnly; SameSite=Lax; Path=/` cookies (`Secure` in production).
  - `POST /api/auth/logout` sets `sessions.revoked_at` inside a transaction, immediately invalidating any replay of the old cookie.

### T3 & T4 — Stale Access After Revocation & Share-Token Abuse (G1, G2)
- **Attack:**
  1. A user opens or saves a direct document URL (`/api/documents/:id/download`) or personal share link (`/api/shares/token/:token/download`) before revocation, then replays it immediately after the owner revokes access.
  2. A browser or intermediary proxy serves a `304 Not Modified` or cached response after revocation.
  3. Another user obtains Bob's `share_token` and attempts to open `/api/shares/token/:token`.
  4. Owner revokes Bob, later re-shares with Bob, and Bob replays the *old* revoked share token.
- **Mitigation:**
  - TrustVault never issues pre-signed external URLs or stateless capability tokens with future expiry. Every request hits the server and checks `revoked_at IS NULL` in real time.
  - `app.set('etag', false)` and `Cache-Control: no-store, no-cache, must-revalidate, private` on all `/api/*` and document responses prevent stale caching or `304` responses.
  - Share-token routes ([`createShareTokenRouter`](./server/routes/shares.ts)) enforce authentication AND verify `row.grantee_user_id === req.user.id || row.doc_owner_id === req.user.id`.
  - Re-sharing inserts a new `document_shares` row with a fresh random `share_token`, keeping previously revoked tokens permanently invalid.

### T5 — View-Only Download Bypass & Self-Escalation (G3)
- **Attack:** A user granted `view` access ignores the UI, calls `GET /api/documents/:id/download` or `GET /api/shares/token/:token/download` directly, or calls `POST /api/documents/:id/shares` to upgrade their own permission to `download`.
- **Mitigation:**
  - `authorizeDocumentAccess(db, user, docId, 'download')` explicitly checks `share.permission === 'download'` (returning `403` when `permission === 'view'`).
  - `createShareTokenRouter` performs the same check on `/api/shares/token/:token/download`.
  - All share management routes require `'manage'` capability (owner or admin only), blocking self-escalation and unauthorized re-sharing.

### T6 & T7 — Non-Owner Destructive Actions & Signup Mass Assignment (G4)
- **Attack:**
  1. A colleague with `download` access attempts to share the document with someone else, revoke another user, delete the document, or read its audit trail.
  2. An attacker sends `{ "role": "admin" }` in the `POST /api/auth/signup` JSON body.
- **Mitigation:**
  - `authorizeDocumentAccess(db, user, docId, 'manage')` allows only `doc.owner_id === user.id || user.role === 'admin'`.
  - `POST /api/auth/signup` validates input with Zod (`signupSchema`) and hardcodes `role = 'user'` in the SQL `INSERT`. Admin accounts can only be seeded via server-side environment configuration (`ADMIN_EMAIL` / `ADMIN_PASSWORD`).

### T8 & T9 — Audit Log Tampering, Gaps, Races, and Deletion (G5)
- **Attack:**
  1. Calling `PUT`, `PATCH`, or `DELETE` on `/api/audit` or `/api/audit/document/:id`.
  2. Modifying or deleting rows directly in the database, or exploiting concurrent writes to fork the hash chain.
  3. Deleting a document to erase the record that someone viewed or downloaded it.
- **Mitigation:**
  - **Application layer:** No edit/delete endpoints exist; any non-GET/HEAD request to `/api/audit*` returns `405 Method Not Allowed`.
  - **Cryptographic hash chain:** Each row in `audit_logs` stores `prev_hash` (the previous row's `entry_hash`, starting from `0x00...00`) and `entry_hash = SHA256(canonical_json(row))`. [`verifyAuditChain`](./server/services/audit.ts) validates sequence continuity (`seq = 1..N` with zero gaps), `prev_hash` linkage, and `entry_hash` recomputation.
  - **Serialized writes:** SQLite uses `BEGIN IMMEDIATE`; PostgreSQL uses `pg_advisory_xact_lock` so concurrent requests cannot fork the hash chain.
  - **Database triggers:** Both SQLite and PostgreSQL schemas install `BEFORE UPDATE` and `BEFORE DELETE` triggers (`prevent_audit_update`, `prevent_audit_delete`) that abort any mutation at the database engine level.
  - **Deletion retention:** Deleting a document permanently purges `document_blobs` (`DELETE FROM document_blobs`), revokes active shares, and sets `documents.deleted_at`, keeping the `audit_logs` history (including the `delete` event) intact.

### T10, T11, T12 — Stored XSS, CSRF, and Path Traversal
- **Stored XSS:** Uploading `.html` or `.svg` containing `<script>` and viewing it on the app origin could otherwise execute JavaScript and read the user's documents. TrustVault's [`sendDocumentContent`](./server/routes/documents.ts) coerces active script MIME types to `text/plain; charset=utf-8` on `/view`, sets `Content-Security-Policy: default-src 'none'; sandbox`, and sets `X-Content-Type-Options: nosniff`.
- **CSRF:** Mutating endpoints check `Origin` against `Host` via [`csrfOriginGuard`](./server/security/auth.ts) in addition to `SameSite=Lax` session cookies.
- **Path Traversal:** Uploaded bytes are stored in `document_blobs` (never written to paths derived from user input), and [`sanitizeFilename`](./server/routes/documents.ts) strips directory components and control/header-injection characters before constructing `Content-Disposition`.
