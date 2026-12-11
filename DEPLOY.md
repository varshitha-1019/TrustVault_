# Deploying TrustVault (`DEPLOY.md`)

TrustVault requires **PostgreSQL** (`DATABASE_URL`), **`APP_ORIGIN`**, a strong **`JWT_SECRET`** (`>= 32` characters, non-placeholder), **`ADMIN_EMAIL`**, and a strong **`ADMIN_PASSWORD`** (`>= 12` characters with mixed classes) whenever `NODE_ENV=production`. Startup will refuse to boot if any of these are missing or weak.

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
   - `JWT_SECRET`: auto-generated cleanly by `render.yaml` (`generateValue: true`).
   - `ADMIN_EMAIL`: e.g., `admin@yourcompany.com`
   - `ADMIN_PASSWORD`: strong password `>= 12` characters (uppercase, lowercase, digit, symbol; do not use placeholders).
   - **Email OTP Variables (recommended via Brevo HTTPS API, since Render blocks SMTP ports):**
     - `EMAIL_PROVIDER`: `brevo`
     - `BREVO_API_KEY`: your Brevo v3 API key (`xkeysib-...`)
     - `MAIL_FROM`: verified sender email address (e.g. `noreply@yourdomain.com`)
     - *(If omitted in production, TrustVault logs a startup warning and disables email verification so signups never break.)*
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
   *(Note: when email verification is enabled in production, `smoke-live.mjs` prints a clear `SKIP` for disposable signups that require reading a real email inbox. Follow the Brevo + manual live OTP steps below.)*

---

## Email Verification Setup with Brevo (HTTPS API)

Cloud platforms such as Render free tier block outbound SMTP ports (`25`/`465`/`587`), so TrustVault sends 6-digit verification codes over HTTPS via Brevo (`https://api.brevo.com/v3/smtp/email`):

1. **Create a free Brevo account** at https://www.brevo.com/ (300 emails/day free tier).
2. **Verify your sender email / domain** under **Senders, Domains & Dedicated IPs** → **Senders** → **Add a sender** (confirm the verification email in your inbox).
3. **Create an API key** under **SMTP & API** → **API Keys** → **Generate a new API key**.
4. **Configure production environment variables** in Render / Fly / Railway:
   - `EMAIL_PROVIDER=brevo`
   - `BREVO_API_KEY=<your-brevo-api-key>`
   - `MAIL_FROM=<your-verified-sender-email>`
   - `JWT_SECRET=<at-least-32-random-characters>` (auto-generated in `render.yaml`)
5. **Manual Live OTP Flow Verification:**
   1. Open `https://<your-app>.onrender.com` and click **Get started free**.
   2. Sign up using a real email inbox you own → confirm TrustVault opens the **Check your email** 6-box code screen (and does **not** sign you in yet).
   3. Confirm the 6-digit code arrives from your verified `MAIL_FROM` sender (expires in 10 minutes).
   4. Test entering a wrong 6-digit code first → confirm an inline alert appears without signing in, and observe the **Resend available in Xs** cooldown countdown.
   5. Sign out/refresh and try signing in before verifying → confirm TrustVault routes you back to the **Check your email** code screen rather than issuing a session.
   6. Enter or paste the valid 6-digit code → confirm immediate sign-in to the dashboard.
   7. Try a non-existent email (e.g., `nobody@example.com`) with any password on **Sign in** → confirm the same generic error as a wrong password and no account created.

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
     JWT_SECRET="$(openssl rand -hex 32)" \
     ADMIN_EMAIL=admin@yourcompany.com \
     ADMIN_PASSWORD="StrongAdminPassword!2026" \
     EMAIL_PROVIDER=brevo \
     BREVO_API_KEY=xkeysib-your-key \
     MAIL_FROM=noreply@yourdomain.com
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
   - `JWT_SECRET=<strong 32+ char random string>`
   - `ADMIN_EMAIL=admin@yourcompany.com`
   - `ADMIN_PASSWORD=<strong 12+ char password>`
   - `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY=...`, `MAIL_FROM=...`
4. Deploy and run `node scripts/smoke-live.mjs https://<your-railway-domain>.up.railway.app`.
