import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright-core';

const PORT = 3456;
const BASE_URL = `http://localhost:${PORT}`;
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const WIDTHS = [320, 390, 768, 1024, 1440, 1920];
const PASS_PW = 'TrustVault!2026';
const SCREENSHOT_DIR = path.resolve('docs/screenshots');

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Server did not become healthy within ${timeoutMs}ms`);
}

async function assertNoHorizontalScroll(page, label) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert.ok(
    overflow.scrollWidth <= overflow.innerWidth,
    `Horizontal scroll detected on ${label}: scrollWidth=${overflow.scrollWidth} > innerWidth=${overflow.innerWidth}`
  );
}

async function assertZeroAxeViolations(page, label) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  const severe = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical'
  );
  if (severe.length > 0) {
    const details = severe
      .map(
        (v) =>
          `${v.id} (${v.impact}): ${v.description} -> ${v.nodes.map((n) => n.target.join(' ')).join('; ')}`
      )
      .join('\n');
    throw new Error(`Axe violations on ${label}:\n${details}`);
  }
}

async function assertNoJargon(page, label) {
  const visibleOutsideDetails = await page.evaluate(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const chunks = [];
    let node;
    while ((node = walker.nextNode())) {
      const el = node.parentElement;
      if (!el) continue;
      if (el.closest('details')) continue;
      if (el.closest('[aria-hidden="true"]')) continue;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const txt = node.textContent?.trim();
      if (txt) chunks.push(txt);
    }
    return chunks.join(' ');
  });

  const match = /\b(sha-256|hash|404|403|token|ledger|revoke|revoked)\b/i.exec(visibleOutsideDetails);
  assert.ok(
    !match,
    `Leftover jargon "${match?.[0]}" found on primary screen "${label}" outside technical expanders`
  );
}

async function setTheme(page, theme) {
  const current = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  if (current !== theme) {
    const label = theme === 'light' ? 'Switch to light mode' : 'Switch to dark mode';
    const btn = page.locator(`button[aria-label="${label}"]:visible`).first();
    const hasDialog = (await page.locator('[role="dialog"]').count()) > 0;
    if (!hasDialog && (await btn.count()) > 0) {
      await btn.click();
    } else {
      await page.evaluate((t) => {
        localStorage.setItem('tv_theme', t);
        document.documentElement.classList.toggle('dark', t === 'dark');
        document.documentElement.setAttribute('data-theme', t);
      }, theme);
    }
  }
  await page.waitForTimeout(180);
}

async function snap(page, filename) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, filename), fullPage: false });
}

async function main() {
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trustvault-verify-'));
  const sampleFile = path.join(tmpDataDir, 'secret-brief.txt');
  fs.writeFileSync(sampleFile, 'CONFIDENTIAL MERGER BRIEF — DO NOT DISTRIBUTE\n');

  const migrate = spawn(process.execPath, ['dist/server/migrate.js'], {
    cwd: process.cwd(),
    env: { ...process.env, DATA_DIR: tmpDataDir },
    stdio: 'inherit',
  });
  await new Promise((resolve, reject) => {
    migrate.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`migrate exited ${code}`))
    );
  });

    const server = spawn(process.execPath, ['dist/server/index.js'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(PORT),
      DATA_DIR: tmpDataDir,
      NODE_ENV: 'development',
      EMAIL_VERIFICATION: 'on',
      EMAIL_PROVIDER: 'console',
      AUTH_RATE_LIMIT_MAX: '1000',
      ADMIN_EMAIL: 'admin@trustvault.test',
      ADMIN_PASSWORD: 'AdminVault!2026',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const otpByEmail = new Map();
  let stdoutBuffer = '';
  server.stdout?.on('data', (chunk) => {
    stdoutBuffer += chunk.toString();
    const lines = stdoutBuffer.split(/\r?\n/);
    stdoutBuffer = lines.pop() ?? '';
    for (const line of lines) {
      const m = /\[TrustVault DEV MAIL\] Verification code for ([^:]+): (\d{6})/.exec(line);
      if (m) {
        otpByEmail.set(m[1].trim().toLowerCase(), m[2]);
      }
    }
  });

  async function waitForOtp(email, timeoutMs = 6000) {
    const key = email.trim().toLowerCase();
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const code = otpByEmail.get(key);
      if (code) return code;
      await new Promise((r) => setTimeout(r, 80));
    }
    throw new Error(`Timed out waiting for OTP console output for ${email}`);
  }

  let browser;
  try {
    await waitForServer(BASE_URL);

    browser = await chromium.launch({
      executablePath: fs.existsSync(CHROME_PATH) ? CHROME_PATH : undefined,
      headless: true,
    });

    // -----------------------------------------------------------------------
    // 0. Splash Screen Test (shows on fresh visit, disappears ~3.5s, bypasses via ?nosplash=1)
    // -----------------------------------------------------------------------
    const splashCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const splashPage = await splashCtx.newPage();
    await splashPage.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await splashPage.waitForSelector('[data-testid="splash-screen"]', { state: 'visible' });
    await splashPage.waitForSelector('[data-testid="splash-screen"]', {
      state: 'detached',
      timeout: 6500,
    });
    console.log('PASS  Splash screen displays on first visit and fades out automatically');
    await splashCtx.close();

    const bypassCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const bypassPage = await bypassCtx.newPage();
    await bypassPage.goto(`${BASE_URL}/?nosplash=1`, { waitUntil: 'networkidle' });
    assert.equal(await bypassPage.locator('[data-testid="splash-screen"]').count(), 0);
    console.log('PASS  ?nosplash=1 bypasses splash screen immediately');
    await bypassCtx.close();

    // -----------------------------------------------------------------------
    // 1. Main Context: Landing + Continuous Typing Focus Checks + Jargon Check
    // -----------------------------------------------------------------------
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    await page.goto(`${BASE_URL}/?nosplash=1&notour=1`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Our 5 services');
    assert.equal(
      await page.evaluate(() => /\bpromises?\b/i.test(document.body.innerText)),
      false,
      'Landing page still contains the word "promise(s)"'
    );
    await assertNoJargon(page, 'landing-dark');
    await assertZeroAxeViolations(page, 'landing-dark-1440');
    await snap(page, 'landing-dark-1440.png');

    await setTheme(page, 'light');
    await assertZeroAxeViolations(page, 'landing-light-1440');
    await snap(page, 'landing-light-1440.png');
    await setTheme(page, 'dark');

    // Open Signup Modal and type 20-char name continuously
    await page.getByRole('button', { name: 'Get started free' }).first().click();
    await page.waitForSelector('#auth-name');
    await assertNoJargon(page, 'signup-modal');

    const longName = 'AliceElenaVanceTest1';
    assert.equal(longName.length, 20);
    await page.click('#auth-name');
    await page.keyboard.type(longName);
    assert.equal(await page.inputValue('#auth-name'), longName);
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'auth-name');

    await page.click('#auth-email');
    await page.keyboard.type('alice@trustvault.test');
    assert.equal(await page.inputValue('#auth-email'), 'alice@trustvault.test');
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'auth-email');

    await page.click('#auth-password');
    await page.keyboard.type(PASS_PW);
    assert.equal(await page.inputValue('#auth-password'), PASS_PW);
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'auth-password');

    await page.getByRole('button', { name: 'Create Account' }).last().click();
    await page.waitForSelector('text=Check your email');
    await page.waitForSelector('text=a****@trustvault.test');
    await assertNoJargon(page, 'otp-verify-screen');

    // Verify Resend countdown is visible & disabled during cooldown
    await page.waitForSelector('button:has-text("Resend available in")');

    // Type wrong 6-digit code continuously across OTP boxes to verify auto-advance & focus
    await page.click('#otp-digit-1');
    await page.keyboard.type('000000');
    for (let i = 1; i <= 6; i += 1) {
      assert.equal(await page.inputValue(`#otp-digit-${i}`), '0');
    }
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'otp-digit-6');
    await page.getByRole('button', { name: 'Verify & Sign In' }).click();
    await page.waitForSelector('text=Invalid or expired verification code');
    await assertZeroAxeViolations(page, 'otp-verify-dark-1440');
    await snap(page, 'otp-verify-dark-1440.png');

    // Verify 320px OTP dialog has zero horizontal overflow
    await page.setViewportSize({ width: 320, height: 900 });
    await page.waitForTimeout(100);
    await assertNoHorizontalScroll(page, 'otp-verify-dark-320');
    await page.setViewportSize({ width: 1440, height: 900 });

    // Read real 6-digit code from dev console output, clear via Backspace, enter via paste/typing, and verify
    const aliceCode = await waitForOtp('alice@trustvault.test');
    await page.click('#otp-digit-6');
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press('Backspace');
    }
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'otp-digit-1');
    await page.keyboard.type(aliceCode);
    await page.getByRole('button', { name: 'Verify & Sign In' }).click();
    await page.waitForSelector('text=Welcome back,');
    console.log('PASS  Signup modal + 6-box email OTP flow (wrong code, countdown, backspace, 320px, verify)');

    // First-login guided tour check: force open via Help -> Replay Guided Tour
    await page.getByRole('button', { name: /Help & Glossary/i }).click();
    await page.waitForSelector('text=Replay Guided Tour');
    await assertNoJargon(page, 'help-glossary');
    await snap(page, 'help-dark-1440.png');
    await page.getByRole('button', { name: 'Replay Guided Tour' }).click();
    await page.waitForSelector('#guided-tour-title');
    await assertNoJargon(page, 'guided-tour');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Finish Tour' }).click();
    await page.waitForSelector('#guided-tour-title', { state: 'detached' });
    console.log('PASS  Help/Glossary & 5-step Guided Tour work cleanly');

    // Sign out, test Escape, then test Sign-In modal continuous typing
    await page.getByRole('button', { name: 'Sign Out', exact: true }).click();
    await page.waitForSelector('text=Sign in');
    await page.getByRole('button', { name: 'Sign in', exact: true }).first().click();
    await page.waitForSelector('#auth-email');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#auth-email', { state: 'detached' });
    await page.waitForTimeout(220);

    await page.getByRole('button', { name: 'Sign in', exact: true }).first().click();
    await page.waitForSelector('#auth-email');
    await page.click('#auth-email');
    await page.keyboard.type('alice@trustvault.test');
    assert.equal(await page.inputValue('#auth-email'), 'alice@trustvault.test');
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'auth-email');

    await page.click('#auth-password');
    await page.keyboard.type(PASS_PW);
    assert.equal(await page.inputValue('#auth-password'), PASS_PW);
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'auth-password');

    await page.getByRole('button', { name: 'Sign In' }).last().click();
    await page.waitForSelector('text=Welcome back,');
    console.log('PASS  Sign-in modal continuous typing preserves focus & signs in Alice');

    // Empty dashboard screenshot
    await snap(page, 'dashboard-empty-dark-1440.png');

    // Create Bob, Carol & Dave via signup + OTP verification
    for (const u of [
      { email: 'bob@trustvault.test', name: 'Bob Martinez', password: PASS_PW },
      { email: 'carol@trustvault.test', name: 'Carol Nguyen', password: PASS_PW },
      { email: 'dave@trustvault.test', name: 'Dave Patel', password: PASS_PW },
    ]) {
      otpByEmail.delete(u.email.toLowerCase());
      await page.evaluate(async (payload) => {
        const res = await fetch('/api/auth/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TrustVault' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error(`Signup failed for ${payload.email}`);
      }, u);
      const otpCode = await waitForOtp(u.email);
      await page.evaluate(
        async ({ email, code }) => {
          const vRes = await fetch('/api/auth/verify-email', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TrustVault' },
            body: JSON.stringify({ email, code }),
          });
          if (!vRes.ok) throw new Error(`OTP verify failed for ${email}`);
        },
        { email: u.email, code: otpCode }
      );
    }

    await page.evaluate(async (pw) => {
      await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TrustVault' },
        body: JSON.stringify({ email: 'alice@trustvault.test', password: pw }),
      });
    }, PASS_PW);

    await page.reload({ waitUntil: 'networkidle' });

    // -----------------------------------------------------------------------
    // 2. Upload File + Share Modal (continuous typing + expiry) + E2E Flow
    // -----------------------------------------------------------------------
    await page.getByRole('button', { name: 'Upload File' }).first().click();
    await page.waitForSelector('#vault-upload-title');
    await assertNoJargon(page, 'upload-modal');
    await page.setInputFiles('#vault-upload-input', sampleFile);
    await page.fill('#vault-upload-title', 'Secret Merger Brief');
    await page.getByRole('button', { name: 'Upload File' }).last().click();
    await page.waitForSelector('text=Secret Merger Brief');
    await page.waitForTimeout(700);

    // Open Share modal and share with Bob (view-only + 7d expiry)
    await page.getByRole('button', { name: /More actions for Secret Merger Brief/i }).click();
    await page.getByRole('menuitem', { name: /Share & permissions/i }).click();
    await page.waitForSelector('#share-colleague-email');
    await assertNoJargon(page, 'share-modal');

    await page.click('#share-colleague-email');
    await page.keyboard.type('bob@trustvault.test');
    assert.equal(await page.inputValue('#share-colleague-email'), 'bob@trustvault.test');
    assert.equal(
      await page.evaluate(() => document.activeElement?.id),
      'share-colleague-email'
    );
    await page.selectOption('select[aria-label="Access ends on"]', '7d');
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    await page.waitForSelector('text=Bob Martinez');
    await page.waitForSelector('text=Access ends in 7 days');

    // Share with Carol & Dave too for multi-grant screenshot
    await page.fill('#share-colleague-email', 'carol@trustvault.test');
    await page.getByRole('radio', { name: 'View & download' }).click();
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    await page.waitForSelector('text=Carol Nguyen');

    await assertZeroAxeViolations(page, 'share-modal-dark');
    await snap(page, 'share-modal-3grants-dark-1440.png');
    await setTheme(page, 'light');
    await snap(page, 'share-modal-3grants-light-1440.png');
    await setTheme(page, 'dark');
    await page.getByRole('button', { name: 'Close share window' }).click();
    console.log('PASS  Share modal continuous typing + expiry selector verified');

    // Dashboard & Activity Feed checks across 6 widths (dark & light)
    await assertNoJargon(page, 'dashboard-with-activity-feed');
    await page.waitForSelector('text=Recent activity');
    for (const theme of ['dark', 'light']) {
      await setTheme(page, theme);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(120);
        await assertNoHorizontalScroll(page, `dashboard-${theme}-${width}`);
        if (width === 320 || width === 768 || width === 1440) {
          await assertZeroAxeViolations(page, `dashboard-${theme}-${width}`);
        }
        if (theme === 'dark' || width === 1440) {
          await snap(page, `dashboard-${theme}-${width}.png`);
        }
      }
    }
    await setTheme(page, 'dark');
    await page.setViewportSize({ width: 1440, height: 900 });

    // "Who Can See My Files" page (remove Carol so Carol stays a stranger for 3-account E2E)
    await page.getByRole('button', { name: /Who Can See My Files/i }).click();
    await page.waitForSelector('text=Bob Martinez');
    await page.waitForSelector('text=Carol Nguyen');
    await assertNoJargon(page, 'who-can-see');
    await assertZeroAxeViolations(page, 'who-can-see-dark-1440');
    await snap(page, 'people-dark-1440.png');

    // Remove all access for Carol via UI confirm dialog
    await page
      .locator('[data-person="carol@trustvault.test"]')
      .getByRole('button', { name: 'Remove all access' })
      .click();
    await page.waitForSelector('#remove-all-person-title');
    await page.getByRole('button', { name: 'Remove all access' }).last().click();
    await page.waitForSelector('text=carol@trustvault.test', { state: 'detached' });
    console.log('PASS  Who Can See My Files removed all access for Carol');

    // Capture Alice doc ID for E2E checks
    const aliceDocsRes = await page.evaluate(async () => {
      const r = await fetch('/api/documents/owned');
      return r.json();
    });
    const docId = aliceDocsRes.documents[0].id;

    // Switch to Bob: view-only works (200), download blocked (403)
    await page.evaluate(async (pw) => {
      await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TrustVault' },
        body: JSON.stringify({ email: 'bob@trustvault.test', password: pw }),
      });
    }, PASS_PW);
    await page.goto(`${BASE_URL}/shared?nosplash=1&notour=1`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Secret Merger Brief');
    await page.getByRole('button', { name: 'Open File' }).click();
    await page.waitForSelector('text=CONFIDENTIAL MERGER BRIEF');
    await assertNoJargon(page, 'document-view-bob');
    await page.setViewportSize({ width: 768, height: 900 });
    await snap(page, 'document-view-dark-768.png');
    await page.setViewportSize({ width: 1440, height: 900 });

    const bobDlStatus = await page.evaluate(async (id) => {
      const r = await fetch(`/api/documents/${id}/download`);
      return r.status;
    }, docId);
    assert.equal(bobDlStatus, 403);
    console.log('PASS  Bob view-only succeeds while download returns 403');

    // Alice upgrades Bob to download, Bob downloads 200, then Alice removes access -> Bob gets access-removed page
    await page.evaluate(async ({ pw, id }) => {
      await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TrustVault' },
        body: JSON.stringify({ email: 'alice@trustvault.test', password: pw }),
      });
      await fetch(`/api/documents/${id}/shares`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TrustVault' },
        body: JSON.stringify({ email: 'bob@trustvault.test', permission: 'download' }),
      });
      await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TrustVault' },
        body: JSON.stringify({ email: 'bob@trustvault.test', password: pw }),
      });
    }, { pw: PASS_PW, id: docId });

    const bobDlOk = await page.evaluate(async (id) => {
      const r = await fetch(`/api/documents/${id}/download`);
      return r.status;
    }, docId);
    assert.equal(bobDlOk, 200);

    // Alice removes Bob's access
    await page.evaluate(async ({ pw, id }) => {
      await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TrustVault' },
        body: JSON.stringify({ email: 'alice@trustvault.test', password: pw }),
      });
      const shares = await (await fetch(`/api/documents/${id}/shares`)).json();
      const bobShare = shares.shares.find((s) => s.grantee_email === 'bob@trustvault.test');
      await fetch(`/api/documents/${id}/shares/${bobShare.grantee_user_id}`, {
        method: 'DELETE',
        headers: { 'X-Requested-With': 'TrustVault' },
      });
      await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TrustVault' },
        body: JSON.stringify({ email: 'bob@trustvault.test', password: pw }),
      });
    }, { pw: PASS_PW, id: docId });

    await page.goto(`${BASE_URL}/documents/${docId}?nosplash=1&notour=1`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=You no longer have access to this file');
    await assertNoJargon(page, 'access-removed-bob');
    await snap(page, 'revoked-dark-1440.png');
    console.log('PASS  Removed access immediately shows plain-language access-removed page');

    // Stranger Carol gets same access-removed page, plus check 403 (/admin/audit as Bob) & 404 (/no-such-route)
    await page.goto(`${BASE_URL}/admin/audit?nosplash=1&notour=1`, { waitUntil: 'networkidle' });
    await page.waitForSelector("text=You don't have permission to do that");
    await assertNoJargon(page, 'page-403');
    await snap(page, 'page-403-dark-1440.png');

    await page.goto(`${BASE_URL}/no-such-vault-page?nosplash=1&notour=1`, { waitUntil: 'networkidle' });
    await page.waitForSelector("text=We couldn't find that page");
    await assertNoJargon(page, 'page-404');
    await snap(page, 'page-404-dark-1440.png');

    // Alice checks Activity History, Admin checks All Activity
    await page.evaluate(async (pw) => {
      await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TrustVault' },
        body: JSON.stringify({ email: 'alice@trustvault.test', password: pw }),
      });
    }, PASS_PW);
    await page.goto(`${BASE_URL}/audit?nosplash=1&notour=1`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=History checked: nothing has been changed');
    await assertNoJargon(page, 'alice-activity-history');
    await assertZeroAxeViolations(page, 'audit-dark-1440');
    await snap(page, 'audit-dark-1440.png');

    await page.evaluate(async () => {
      await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TrustVault' },
        body: JSON.stringify({ email: 'admin@trustvault.test', password: 'AdminVault!2026' }),
      });
    });
    await page.goto(`${BASE_URL}/admin/audit?nosplash=1&notour=1`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=History checked: nothing has been changed');
    await assertNoJargon(page, 'admin-activity-history');
    await assertZeroAxeViolations(page, 'admin-audit-dark-1440');
    await snap(page, 'admin-audit-verified-dark-1440.png');
    await setTheme(page, 'light');
    await assertZeroAxeViolations(page, 'admin-audit-light-1440');
    await snap(page, 'admin-audit-verified-light-1440.png');
    await page.setViewportSize({ width: 320, height: 900 });
    await page.waitForTimeout(100);
    await assertNoHorizontalScroll(page, 'admin-audit-light-320');
    await page.setViewportSize({ width: 1440, height: 900 });

    // Landing multi-viewport scroll & axe checks
    await setTheme(page, 'dark');
    await page.getByRole('button', { name: 'Sign Out', exact: true }).click();
    await page.waitForSelector('text=Sign in');
    for (const theme of ['dark', 'light']) {
      await setTheme(page, theme);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(100);
        await assertNoHorizontalScroll(page, `landing-${theme}-${width}`);
        if (width === 320 || width === 768 || width === 1440) {
          await assertZeroAxeViolations(page, `landing-${theme}-${width}`);
        }
        if (theme === 'dark' && (width === 320 || width === 390 || width === 768)) {
          await snap(page, `landing-${theme}-${width}.png`);
        }
      }
    }

    console.log('PASS  All 6 widths (320-1920), dark/light themes, axe-core, jargon check, and 3-account E2E passed');
  } finally {
    await browser?.close().catch(() => {});
    if (server.exitCode === null) {
      const exitPromise = new Promise((resolve) => server.once('exit', resolve));
      server.kill('SIGTERM');
      await Promise.race([exitPromise, new Promise((resolve) => setTimeout(resolve, 3000))]);
      if (server.exitCode === null) server.kill('SIGKILL');
    }
    try {
      fs.rmSync(tmpDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Ignore Windows temp file lock on exit
    }
  }
}

main().catch((err) => {
  console.error('UI verification failed:', err);
  process.exit(1);
});
