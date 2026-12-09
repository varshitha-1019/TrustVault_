# TrustVault

Confidential document sharing with server-enforced access control, immediate revocation, and a tamper-evident append-only audit trail.

## Security Guarantees
- **G1 — Zero Unauthorized Access:** Every document endpoint checks server-side session identity and authorization (`authorizeDocumentAccess`) against the authoritative database state. Uploaded files are stored as database blobs outside any static directory and are private by default.
- **G2 — Immediate Revocation:** Revoking a user's share sets `revoked_at` immediately. Direct document routes (`/api/documents/:id/*`), share token routes (`/api/shares/token/:token/*`), and `Shared With Me` listings all refuse access immediately, and `Cache-Control: no-store` + disabled ETags prevent stale cached responses.
- **G3 — Server-Enforced Permission Levels:** `view` users can only access `/view` and receive `403 Forbidden` on `/download` and all sharing routes.
- **G4 — Owners Only:** Only the document owner (or an `admin`) can list shares, grant/modify shares, revoke shares, delete documents, or view a document's audit trail.
- **G5 — Complete & Tamper-Evident Audit Trail:** Security events (`signup`, `login`, `login_failed`, `logout`, `upload`, `share`, `share_updated`, `revoke`, `view`, `download`, `delete`, `access_denied`) are appended to a SHA-256 hash-chained ledger (`audit_logs`) protected by `BEFORE UPDATE` and `BEFORE DELETE` database triggers and `405 Method Not Allowed` API rejections.

## Quick Start (Local)

```bash
npm install
npm run build
npm start
```

Open `http://localhost:3000`. By default, data is persisted locally in `./data/trustvault.db` using Node 22's built-in `node:sqlite`.

### Development Mode

```bash
npm run dev
```

### Run Security Verification Suite

```bash
npm test
npm run typecheck
```

## Deploying Publicly

TrustVault supports both local SQLite (`DATA_DIR`) and PostgreSQL (`DATABASE_URL`) with identical schema, triggers, and transactional hash-chaining.

- **Render (Blueprint):** Push to GitHub and connect via `render.yaml` (includes managed PostgreSQL + `TRUST_PROXY=true`).
- **Docker / Fly.io / Railway:** Use the included `Dockerfile`. Set `DATABASE_URL` (recommended for stateless containers) or mount a persistent volume at `/app/data`.

## Documentation
- [THREATS.md](./THREATS.md) — Threat model, mitigations, and proving tests.
- [PROMPTS.md](./PROMPTS.md) — Engineering & AI correction log.
