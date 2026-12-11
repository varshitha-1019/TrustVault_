# TrustVault

Confidential document sharing with server-enforced access control, immediate revocation, and a tamper-evident append-only audit trail.

## Security Guarantees
- **G1 — Zero Unauthorized Access:** Every document, share, and audit route enforces server-side authorization (`authorizeDocumentAccess`). Non-owner, non-shared, nonexistent, and deleted document requests return identical `404` responses. Files are stored in `document_blobs` (never a static folder) and are private by default.
- **G2 — Immediate Revocation:** Revoking a grant sets `revoked_at` immediately. Direct `/api/documents/:id/*` endpoints, `/api/shares/token/:token/*` links, and `Shared With Me` listings reject access immediately, backed by `Cache-Control: no-store` and disabled ETags.
- **G3 — Server-Enforced Permission Levels:** `VIEW`-only users can open `/view` (`200`) but receive `403 Forbidden` on `/download` and cannot self-escalate or manage shares.
- **G4 — Owners Only:** Only the document owner (or an `admin`) can list/grant/modify/revoke shares, delete documents, or inspect `GET /api/documents/:id/audit`. Admins also have paginated global audit access (`GET /api/audit`) and CSV export (`GET /api/audit/export`).
- **G5 — Complete & Tamper-Evident Audit Trail:** Security actions (`signup`, `login`, `login_failed`, `logout`, `upload`, `share`, `share_updated`, `revoke`, `view`, `download`, `delete`, `access_denied`) are appended in a serialized SHA-256 hash chain (`audit_logs`) protected by DB triggers (`BEFORE UPDATE`, `BEFORE DELETE`, Postgres `BEFORE TRUNCATE`), optional `REVOKE` role hardening, and `405` API rejections.

## Local Setup

```bash
npm install
npm run build
npm run migrate
npm run seed
npm start
```

Open `http://localhost:3000`. Locally (when `NODE_ENV` is not `production`), TrustVault uses Node 22's built-in `node:sqlite` stored under `DATA_DIR` (`./data/trustvault.db`).

### Development & Verification

```bash
npm run dev          # Vite + tsx watch
npm run typecheck    # TypeScript check (client + server)
npm test             # Security integration suite (SQLite)
npm run test:pg      # Full parity suite on PostgreSQL (auto-starts embedded-postgres, or uses DATABASE_URL)
npm run build        # Production client + server build
```

## Key Features
- **Plain-Language Interface & Interactive Help:** Everyday wording (**Our 5 services**, `Can view only`, `Can view and download`, `Remove access`), `?` glossary tooltips, a dedicated **Help & Glossary** page (`/help`) with a collapsed **For technical reviewers** section, and a 5-step **Guided Tour**.
- **Hybrid JWT Sessions & Email OTP Verification:** Signed HS256 JWT cookies (`jose`, `HttpOnly`, `SameSite=Lax`, 8h TTL) validated against live server-side `sessions` rows on every request so logout kills the token immediately, paired with 6-digit email OTP signup verification (`crypto.randomInt`, HMAC hash, 10m expiry, 5-attempt cap, 60s resend cooldown) via Brevo HTTPS API (`console` in local dev).
- **Optional Share Expiry (`Access ends on...`):** Owners can set automatic end dates (`Never`, `1 day`, `7 days`, `30 days`, or custom date/time) and adjust them anytime; expired shares immediately return uniform `404` and record `access_denied`.
- **Who Can See My Files (`/people`):** Per-person view of everyone who can access your files with one-click **Remove all access**.
- **Friendly Activity Feed & Report Export:** Plain-sentence recent activity feed on the dashboard plus tamper-evident activity timeline (`/audit`, `/admin/audit`) with CSV export.

## UI & Security Previews

![TrustVault Landing & Services](./docs/screenshots/landing-dark-1440.png)

![TrustVault Email Verification (OTP)](./docs/screenshots/otp-verify-dark-1440.png)

![TrustVault Vault Dashboard](./docs/screenshots/dashboard-dark-1440.png)

![TrustVault Who Can See My Files](./docs/screenshots/people-dark-1440.png)

![TrustVault Activity History](./docs/screenshots/audit-dark-1440.png)

## Demo Accounts (after `npm run seed`)

Default passwords:
- **Admin:** `AdminVault!2026` (override with `ADMIN_PASSWORD`)
- **Demo Users:** `TrustVault!2026` (override with `DEMO_PASSWORD`)

| Role | Email | Password | Notes |
|---|---|---|---|
| Admin | `admin@trustvault.local` | `AdminVault!2026` | Global audit ledger (`/admin/audit`), CSV export, management access |
| User (Owner) | `alice@trustvault.local` | `TrustVault!2026` | Owns 2 sample documents; shares memo with Bob as `VIEW` |
| User (Sharee) | `bob@trustvault.local` | `TrustVault!2026` | Has `VIEW` access on Alice's Q4 Board Memo |
| User (Stranger) | `carol@trustvault.local` | `TrustVault!2026` | Zero shared documents; verifies G1 isolation |

## Environment Variables

See [`.env.example`](./.env.example). In `NODE_ENV=production`, startup refuses to boot without:
- `DATABASE_URL` (PostgreSQL required; SQLite is disabled in production)
- `APP_ORIGIN` (e.g. `https://trustvault.onrender.com`)
- `JWT_SECRET` (`>= 32` chars, non-placeholder; auto-generated in `render.yaml`)
- `ADMIN_EMAIL` and a strong `ADMIN_PASSWORD` (`>= 12` chars, mixed classes, non-placeholder)
- Optional in production (recommended): `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`, `MAIL_FROM` (if omitted, TrustVault logs a startup warning and disables email verification so signups remain usable)

## Deployment

See [DEPLOY.md](./DEPLOY.md) for click-by-click Render + PostgreSQL setup (using [`render.yaml`](./render.yaml)), Fly.io / Railway Docker instructions, and live verification via [`scripts/smoke-live.mjs`](./scripts/smoke-live.mjs).

## Submission Checklist

- [ ] Private GitHub repository created and pushed (`main` branch)
- [ ] Deployed live on Render / Fly / Railway with `NODE_ENV=production`, `DATABASE_URL`, `APP_ORIGIN`, `ADMIN_EMAIL`, and strong `ADMIN_PASSWORD`
- [ ] Live verification passed: `node scripts/smoke-live.mjs https://<your-app>.onrender.com`
- [ ] Postgres parity test passed in Docker/CI: `docker compose up -d && npm run test:pg`
- [ ] [`THREATS.md`](./THREATS.md) reviewed against test names and limitations
- [ ] [`PROMPTS.md`](./PROMPTS.md) updated with your personal notes under `MY OWN NOTES`
- [ ] Submission form completed with public link & repo URL (make repo public after deadline)

## Documentation
- [DEPLOY.md](./DEPLOY.md) — Step-by-step cloud deployment & verification guide.
- [AUDIT_NOTES.md](./AUDIT_NOTES.md) — Phase-by-phase security & readiness audit findings.
- [THREATS.md](./THREATS.md) — Threat model, mitigations, proving tests, and honest limitations.
- [PROMPTS.md](./PROMPTS.md) — AI engineering & correction log.
