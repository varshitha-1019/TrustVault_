# Deploying TrustVault (`DEPLOY.md`)

TrustVault requires **PostgreSQL** (`DATABASE_URL`), **`APP_ORIGIN`**, **`ADMIN_EMAIL`**, and a strong **`ADMIN_PASSWORD`** (`>= 12` characters with mixed classes) whenever `NODE_ENV=production`. Startup will refuse to boot if any of these are missing or weak.

> **Local PostgreSQL Parity Check:** Run `npm run test:pg` (starts `embedded-postgres` automatically when `DATABASE_URL` is unset, or tests directly against a Neon/Docker `DATABASE_URL`).

---

## Option 1: Render + Free Managed PostgreSQL (Recommended)

### Step-by-Step Setup
1. **Push your repository to GitHub (private until deadline):**
   ```bash
   git remote add origin https://github.com/<your-user>/<your-repo>.git
   git push -u origin main
   ```
2. **Create Blueprint in Render:**
   - Open [Render Dashboard](https://dashboard.render.com/) → **New +** → **Blueprint**.
   - Connect your GitHub account and select your private `TrustVault` repository.
   - Render detects [`render.yaml`](./render.yaml) (`trustvault` web service + `trustvault-db` free PostgreSQL).
3. **Fill Required Environment Variables when prompted:**
   - `APP_ORIGIN`: `https://<your-service-name>.onrender.com` (match the Render service URL exactly, no trailing slash).
   - `ADMIN_EMAIL`: e.g., `admin@yourcompany.com`
   - `ADMIN_PASSWORD`: strong password `>= 12` characters (uppercase, lowercase, digit, symbol; do not use placeholders).
4. **Deploy & Wait for Health Check:**
   - Render runs `npm ci && npm run build`, then `npm run migrate && npm start`, and polls `/api/health`.
5. **Seed Demo Accounts (Optional, for evaluation/demo):**
   - In Render Dashboard → `trustvault` service → **Shell**, run:
     ```bash
     DEMO_PASSWORD="YourDemoPass!2026" npm run seed
     ```
   - This creates `alice@trustvault.local`, `bob@trustvault.local`, and `carol@trustvault.local` with sample documents.
6. **Harden the PostgreSQL Role (Recommended Defense-in-Depth):**
   - Connect to `trustvault-db` using the External Database URL / `psql` as the DB owner and apply [`server/db/postgres-hardening.sql`](./server/db/postgres-hardening.sql) (replacing `trustvault_app` with your application role if separate).
7. **Verify Live Deployment:**
   ```bash
   node scripts/smoke-live.mjs https://<your-service-name>.onrender.com
   ```

---

## Option 2: Fly.io (Docker + Fly Postgres)

1. Install `flyctl` and sign in (`fly auth login`).
2. Launch app without deploying yet:
   ```bash
   fly launch --no-deploy --dockerfile Dockerfile
   ```
3. Provision Postgres and attach:
   ```bash
   fly postgres create --name trustvault-pg
   fly postgres attach trustvault-pg
   ```
4. Set production secrets:
   ```bash
   fly secrets set \
     NODE_ENV=production \
     TRUST_PROXY=true \
     APP_ORIGIN=https://<your-fly-app>.fly.dev \
     ADMIN_EMAIL=admin@yourcompany.com \
     ADMIN_PASSWORD="StrongAdminPassword!2026"
   ```
5. Deploy and verify:
   ```bash
   fly deploy
   node scripts/smoke-live.mjs https://<your-fly-app>.fly.dev
   ```

---

## Option 3: Railway (Docker + PostgreSQL Plugin)

1. Create a new Railway project → **Deploy from GitHub repo** (uses [`Dockerfile`](./Dockerfile)).
2. Add a **PostgreSQL** service in the same project and link `DATABASE_URL` to the web service.
3. Under **Variables**, set:
   - `NODE_ENV=production`
   - `TRUST_PROXY=true`
   - `APP_ORIGIN=https://<your-railway-domain>.up.railway.app`
   - `ADMIN_EMAIL=admin@yourcompany.com`
   - `ADMIN_PASSWORD=<strong 12+ char password>`
4. Deploy and run `node scripts/smoke-live.mjs https://<your-railway-domain>.up.railway.app`.
