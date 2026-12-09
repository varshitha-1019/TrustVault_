# TrustVault

Confidential document sharing with server-enforced access control, immediate revocation, and a tamper-evident append-only audit trail.

## Security Guarantees
- **G1 — Zero Unauthorized Access:** Every document, share, and audit route enforces server-side authorization (`authorizeDocumentAccess`). Non-owner, non-shared, nonexistent, and deleted document requests return identical `404` responses. Files are stored in `document_blobs` (never a static folder) and are private by default.
- **G2 — Immediate Revocation:** Revoking a grant sets `revoked_at` immediately. Direct `/api/documents/:id/*` endpoints, `/api/shares/token/:token/*` links, and `Shared With Me` listings reject access immediately, backed by `Cache-Control: no-store` and disabled ETags.
- **G3 — Server-Enforced Permission Levels:** `VIEW`-only users can open `/view` (`200`) but receive `403 Forbidden` on `/download` and cannot self-escalate or manage shares.
- **G4 — Owners Only:** Only the document owner (or an `admin`) can list/grant/modify/revoke shares, delete documents, or inspect `GET /api/documents/:id/audit`. Admins also have paginated global audit access (`GET /api/audit`) and CSV export (`GET /api/audit/export`).
- **G5 — Complete & Tamper-Evident Audit Trail:** Security actions (`signup`, `login`, `login_failed`, `logout`, `upload`, `share`, `share_updated`, `revoke`, `view`, `download`, `delete`, `access_denied`) are appended in a serialized SHA-256 hash chain (`audit_logs`) protected by DB triggers (`BEFORE UPDATE`, `BEFORE DELETE`, Postgres `BEFORE TRUNCATE`) and `405` API rejections.

## Local Setup

```bash
npm install
npm run build
npm run migrate
npm run seed
npm start
```

Open `http://localhost:3000`. Locally (when `NODE_ENV` is not `production`), TrustVault uses Node 22's built-in `node:sqlite` stored under `DATA_DIR` (`./data/trustvault.db`).

### Development Mode

```bash
npm run dev
```

### Verification Commands

```bash
npm run typecheck
npm test
npm run build
```

## Demo Accounts (after `npm run seed`)

Default demo password: `TrustVault!2026` (override with `DEMO_PASSWORD`), Admin password: `AdminVault!2026` (override with `ADMIN_PASSWORD`).

| Role | Email | Notes |
|---|---|---|
| Admin | `admin@trustvault.local` | Global audit ledger (`/admin/audit`), CSV export, management capabilities |
| User (Owner) | `alice@trustvault.local` | Owns 2 sample documents; shares memo with Bob as `VIEW` |
| User (Sharee) | `bob@trustvault.local` | Has `VIEW` access on Alice's Q4 Board Memo |
| User (Stranger) | `carol@trustvault.local` | Zero shared documents; verifies G1 isolation |

## Environment Variables

See [`.env.example`](./.env.example):
- `PORT` — HTTP port (default `3000`)
- `NODE_ENV` — Set to `production` in production (enables `Secure` cookies, HSTS, and requires `DATABASE_URL`)
- `DATABASE_URL` — PostgreSQL connection string (**mandatory when `NODE_ENV=production`**; SQLite is disabled in production)
- `DATA_DIR` — Local SQLite directory when `NODE_ENV !== 'production'` (default `./data`)
- `SESSION_TTL_HOURS` — Session lifetime in hours (default `24`)
- `MAX_UPLOAD_BYTES` — Upload cap in bytes (default `10485760` = 10 MB)
- `AUTH_RATE_LIMIT_WINDOW_MS` / `AUTH_RATE_LIMIT_MAX` — Sliding window auth rate limit
- `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` — Optional initial admin seeded during `migrate` / startup
- `TRUST_PROXY` — Set `true` behind Render, Railway, Fly.io, or Nginx

## Production Deployment

### 1. Render Blueprint (Recommended)
1. Push this repository to a private GitHub repo.
2. In Render, create a **Blueprint** pointing to your repo; [`render.yaml`](./render.yaml) provisions the Node 22 web service and managed PostgreSQL database (`trustvault-db`), runs `npm run migrate && npm start`, and health-checks `/api/health`.
3. Optionally harden the Postgres application role as database owner/superuser using [`server/db/postgres-hardening.sql`](./server/db/postgres-hardening.sql):
   ```sql
   REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_logs FROM trustvault_app;
   GRANT SELECT, INSERT ON TABLE audit_logs TO trustvault_app;
   ```

### 2. Docker / Railway / Fly.io
Build and run [`Dockerfile`](./Dockerfile) (Node 22, builds client + server, executes `node dist/server/migrate.js && node dist/server/index.js`):
```bash
docker build -t trustvault .
docker run -p 3000:3000 -e NODE_ENV=production -e DATABASE_URL=postgres://... trustvault
```

## Documentation
- [AUDIT_NOTES.md](./AUDIT_NOTES.md) — Phase-by-phase security & readiness audit findings.
- [THREATS.md](./THREATS.md) — Threat model, mitigations, proving tests, and honest limitations.
- [PROMPTS.md](./PROMPTS.md) — AI engineering & correction log.
