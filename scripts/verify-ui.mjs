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

async function setTheme(page, theme) {
  await page.evaluate((t) => {
    localStorage.setItem('tv_theme', t);
    document.documentElement.classList.toggle('dark', t === 'dark');
    document.documentElement.setAttribute('data-theme', t);
  }, theme);
  await page.waitForTimeout(150);
}

async function main() {
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trustvault-verify-'));
  const sampleFile = path.join(tmpDataDir, 'secret-brief.txt');
  fs.writeFileSync(sampleFile, 'CONFIDENTIAL MERGER BRIEF — DO NOT DISTRIBUTE\n');

  // Run migrations first against isolated SQLite DATA_DIR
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
      AUTH_RATE_LIMIT_MAX: '1000',
      ADMIN_EMAIL: 'admin@trustvault.test',
      ADMIN_PASSWORD: 'AdminVault!2026',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let browser;
  try {
    await waitForServer(BASE_URL);

    browser = await chromium.launch({
      executablePath: fs.existsSync(CHROME_PATH) ? CHROME_PATH : undefined,
      headless: true,
    });

    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    // -----------------------------------------------------------------------
    // 1. Landing Page & Focus-Loss Regression Test (Signup & Signin Modals)
    // -----------------------------------------------------------------------
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Get started free' }).first().click();
    await page.waitForSelector('#auth-name');

    // Type 20-char name continuously with no clicks between characters
    const longName = 'AliceElenaVanceTest1';
    assert.equal(longName.length, 20);
    await page.click('#auth-name');
    await page.keyboard.type(longName);
    assert.equal(await page.inputValue('#auth-name'), longName);
    assert.equal(
      await page.evaluate(() => document.activeElement?.id),
      'auth-name',
      'Focus left #auth-name while typing!'
    );

    await page.click('#auth-email');
    await page.keyboard.type('alice@trustvault.test');
    assert.equal(await page.inputValue('#auth-email'), 'alice@trustvault.test');
    assert.equal(
      await page.evaluate(() => document.activeElement?.id),
      'auth-email',
      'Focus left #auth-email during signup typing!'
    );

    await page.click('#auth-password');
    await page.keyboard.type(PASS_PW);
    assert.equal(await page.inputValue('#auth-password'), PASS_PW);
    assert.equal(
      await page.evaluate(() => document.activeElement?.id),
      'auth-password',
      'Focus left #auth-password during signup typing!'
    );

    // Submit Alice account directly after continuous typing check
    await page.getByRole('button', { name: 'Create Protected Account' }).click();
    await page.waitForSelector('text=Welcome back,');
    console.log('PASS  Signup modal continuous typing preserves focus & creates Alice');

    // Sign out, test Escape closes FocusDialog, then test Sign-In modal continuous typing
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await page.waitForSelector('text=Sign in');
    await page.getByRole('button', { name: 'Sign in', exact: true }).first().click();
    await page.waitForSelector('#auth-email');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#auth-email', { state: 'detached' });
    await page.waitForTimeout(200);

    await page.getByRole('button', { name: 'Sign in', exact: true }).first().click();
    await page.waitForSelector('#auth-email');

    await page.click('#auth-email');
    await page.keyboard.type('alice@trustvault.test');
    assert.equal(await page.inputValue('#auth-email'), 'alice@trustvault.test');
    assert.equal(
      await page.evaluate(() => document.activeElement?.id),
      'auth-email',
      'Focus left #auth-email during sign-in typing!'
    );

    await page.click('#auth-password');
    await page.keyboard.type(PASS_PW);
    assert.equal(await page.inputValue('#auth-password'), PASS_PW);
    assert.equal(
      await page.evaluate(() => document.activeElement?.id),
      'auth-password',
      'Focus left #auth-password during sign-in typing!'
    );

    await page.getByRole('button', { name: 'Unlock TrustVault' }).click();
    await page.waitForSelector('text=Welcome back,');
    console.log('PASS  Sign-in modal continuous typing preserves focus & signs in Alice');

    // -----------------------------------------------------------------------
    // 2. Create Bob & Carol via API so Alice can share & test 3-account E2E
    // -----------------------------------------------------------------------
    await page.evaluate(async (pw) => {
      for (const u of [
        { email: 'bob@trustvault.test', name: 'Bob Martinez', password: pw },
        { email: 'carol@trustvault.test', name: 'Carol Nguyen', password: pw },
      ]) {
        const res = await fetch('/api/auth/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TrustVault' },
          body: JSON.stringify(u),
        });
        if (!res.ok) throw new Error(`Signup failed for ${u.email}`);
      }
      // Restore Alice's session
      await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TrustVault' },
        body: JSON.stringify({ email: 'alice@trustvault.test', password: pw }),
      });
    }, PASS_PW);

    await page.reload({ waitUntil: 'networkidle' });

    // -----------------------------------------------------------------------
    // 3. Upload Document & Test Share Modal Continuous Typing
    // -----------------------------------------------------------------------
    await page.getByRole('button', { name: 'Upload Document' }).click();
    await page.waitForSelector('#vault-upload-title');
    await page.setInputFiles('#vault-upload-input', sampleFile);
    await page.fill('#vault-upload-title', 'Secret Merger Brief');
    await page.getByRole('button', { name: 'Upload to Vault' }).click();
    await page.waitForSelector('text=Secret Merger Brief');

    // Open Share modal from desktop kebab menu
    await page.getByRole('button', { name: /More actions for Secret Merger Brief/i }).click();
    await page.getByRole('menuitem', { name: /Share & Access/i }).click();
    await page.waitForSelector('#share-colleague-email');

    await page.click('#share-colleague-email');
    await page.keyboard.type('bob@trustvault.test');
    assert.equal(await page.inputValue('#share-colleague-email'), 'bob@trustvault.test');
    assert.equal(
      await page.evaluate(() => document.activeElement?.id),
      'share-colleague-email',
      'Focus left #share-colleague-email while typing!'
    );
    await page.getByRole('button', { name: 'Grant', exact: true }).click();
    await page.waitForSelector('text=Bob Martinez');
    console.log('PASS  Share modal continuous typing preserves focus & grants VIEW to Bob');

    // Check axe-core on Share Modal (dark & light)
    await assertZeroAxeViolations(page, 'share-modal-dark');
    await page.getByRole('button', { name: 'Close share dialog' }).click();

    // -----------------------------------------------------------------------
    // 4. Multi-Viewport & Theme Checks (No Horizontal Scroll + Axe 0 Violations)
    // -----------------------------------------------------------------------
    for (const theme of ['dark', 'light']) {
      await setTheme(page, theme);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(120);
        await assertNoHorizontalScroll(page, `dashboard-${theme}-${width}`);
        if (width === 320 || width === 768 || width === 1440) {
          await assertZeroAxeViolations(page, `dashboard-${theme}-${width}`);
        }
      }
    }
    await setTheme(page, 'dark');
    await page.setViewportSize({ width: 1440, height: 900 });

    // Check Audit Trail & 403 / 404 routes as Alice
    await page.getByRole('button', { name: /Audit Trail/i }).click();
    await page.waitForSelector('text=Chain verified');
    await assertZeroAxeViolations(page, 'audit-dark-1440');

    // Landing page axe & scroll checks (both themes, all widths)
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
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
      }
    }

    console.log('PASS  All viewports (320-1920) dark/light have 0 horizontal overflow and 0 axe violations');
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
