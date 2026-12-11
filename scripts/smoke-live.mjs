#!/usr/bin/env node
/**
 * Live deployment security smoke test for TrustVault.
 * Usage: node scripts/smoke-live.mjs https://<your-app>.onrender.com
 */

import assert from 'node:assert/strict';

const rawBase = process.argv[2];
if (!rawBase) {
  console.error('Usage: node scripts/smoke-live.mjs <BASE_URL>');
  process.exit(1);
}

const BASE_URL = rawBase.replace(/\/+$/, '');
const RUN_ID = Date.now();
const PASS_PW = 'SmokeTest!2026';

let passed = 0;
let failed = 0;

async function step(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL  ${name} -> ${err instanceof Error ? err.message : String(err)}`);
  }
}

function extractCookie(res) {
  const list =
    typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : res.headers.get('set-cookie')
        ? [res.headers.get('set-cookie')]
        : [];
  const raw = list.find((c) => c.startsWith('tv_session='));
  if (!raw) throw new Error('Missing tv_session cookie in response');
  return raw.split(';')[0];
}

async function apiFetch(path, { method = 'GET', cookie, body, headers = {} } = {}) {
  const merged = {
    'X-Requested-With': 'TrustVault',
    ...headers,
  };
  if (cookie) merged.Cookie = cookie;
  if (body && !(body instanceof FormData)) {
    merged['Content-Type'] = 'application/json';
  }
  return fetch(`${BASE_URL}${path}`, {
    method,
    headers: merged,
    body: body && !(body instanceof FormData) ? JSON.stringify(body) : body,
  });
}

async function main() {
  console.log(`TrustVault live smoke test against ${BASE_URL} (run ${RUN_ID})\n`);

  let aliceCookie = '';
  let bobCookie = '';
  let carolCookie = '';
  let bobId = '';
  let docId = '';
  let shareToken = '';

  await step('Health check returns 200 ok', async () => {
    const res = await fetch(`${BASE_URL}/api/health`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.status, 'ok');
  });

  await step('Unauthenticated request without cookie returns 401', async () => {
    const res = await fetch(`${BASE_URL}/api/documents/owned`);
    assert.equal(res.status, 401);
  });

  let requiresVerification = false;
  await step('Sign up Alice (owner), Bob (sharee), and Carol (stranger)', async () => {
    const rA = await apiFetch('/api/auth/signup', {
      method: 'POST',
      body: { email: `alice-${RUN_ID}@smoke.test`, name: 'Alice Smoke', password: PASS_PW },
    });
    assert.equal(rA.status, 201, `Alice signup failed (${rA.status})`);
    const bodyA = await rA.json();
    if (bodyA.requiresVerification) {
      requiresVerification = true;
      console.log(
        'SKIP  Signup step: server has EMAIL_VERIFICATION=on (automated smoke test cannot read external email inboxes). Use manual OTP testing in DEPLOY.md.'
      );
      return;
    }
    aliceCookie = extractCookie(rA);

    const rB = await apiFetch('/api/auth/signup', {
      method: 'POST',
      body: { email: `bob-${RUN_ID}@smoke.test`, name: 'Bob Smoke', password: PASS_PW },
    });
    assert.equal(rB.status, 201, `Bob signup failed (${rB.status})`);
    bobCookie = extractCookie(rB);
    bobId = (await rB.json()).user.id;

    const rC = await apiFetch('/api/auth/signup', {
      method: 'POST',
      body: { email: `carol-${RUN_ID}@smoke.test`, name: 'Carol Smoke', password: PASS_PW },
    });
    assert.equal(rC.status, 201, `Carol signup failed (${rC.status})`);
    carolCookie = extractCookie(rC);
  });

  if (requiresVerification) {
    console.log(
      `\nSKIPPED authenticated end-to-end steps against ${BASE_URL}: EMAIL_VERIFICATION is enabled.`
    );
    return;
  }

  await step('Alice uploads a confidential document', async () => {
    const form = new FormData();
    form.append('title', `Smoke Secret ${RUN_ID}`);
    form.append(
      'file',
      new Blob([`Top secret live verification payload ${RUN_ID}`], { type: 'text/plain' }),
      'smoke-secret.txt'
    );
    const res = await apiFetch('/api/documents', {
      method: 'POST',
      cookie: aliceCookie,
      body: form,
    });
    assert.equal(res.status, 201, `Upload failed (${res.status})`);
    docId = (await res.json()).document.id;
  });

  await step('Alice shares document with Bob at VIEW permission', async () => {
    const res = await apiFetch(`/api/documents/${docId}/shares`, {
      method: 'POST',
      cookie: aliceCookie,
      body: { email: `bob-${RUN_ID}@smoke.test`, permission: 'view' },
    });
    assert.equal(res.status, 201);
    shareToken = (await res.json()).share.share_token;
    assert.ok(shareToken);
  });

  await step('Bob VIEW succeeds (200) while DOWNLOAD is blocked (403)', async () => {
    const viewRes = await apiFetch(`/api/documents/${docId}/view`, { cookie: bobCookie });
    assert.equal(viewRes.status, 200);
    const dlRes = await apiFetch(`/api/documents/${docId}/download`, { cookie: bobCookie });
    assert.equal(dlRes.status, 403);
  });

  await step('Alice upgrades Bob to DOWNLOAD and Bob downloads (200)', async () => {
    const upRes = await apiFetch(`/api/documents/${docId}/shares`, {
      method: 'POST',
      cookie: aliceCookie,
      body: { email: `bob-${RUN_ID}@smoke.test`, permission: 'download' },
    });
    assert.equal(upRes.status, 200);

    const dlRes = await apiFetch(`/api/documents/${docId}/download`, { cookie: bobCookie });
    assert.equal(dlRes.status, 200);
    const text = await dlRes.text();
    assert.match(text, /Top secret live verification payload/);
  });

  await step('Alice revokes Bob and old doc URL + share token immediately return 404', async () => {
    const revRes = await apiFetch(`/api/documents/${docId}/shares/${bobId}`, {
      method: 'DELETE',
      cookie: aliceCookie,
    });
    assert.equal(revRes.status, 200);

    assert.equal(
      (await apiFetch(`/api/documents/${docId}/view`, { cookie: bobCookie })).status,
      404
    );
    assert.equal(
      (await apiFetch(`/api/documents/${docId}/download`, { cookie: bobCookie })).status,
      404
    );
    assert.equal(
      (await apiFetch(`/api/shares/token/${shareToken}/view`, { cookie: bobCookie })).status,
      404
    );
  });

  await step('Stranger Carol receives 404 on document & share token', async () => {
    assert.equal(
      (await apiFetch(`/api/documents/${docId}`, { cookie: carolCookie })).status,
      404
    );
    assert.equal(
      (await apiFetch(`/api/shares/token/${shareToken}`, { cookie: carolCookie })).status,
      404
    );
  });

  await step('Alice inspects document audit trail and /api/audit/verify passes', async () => {
    const auditRes = await apiFetch(`/api/documents/${docId}/audit`, { cookie: aliceCookie });
    assert.equal(auditRes.status, 200);
    const auditData = await auditRes.json();
    const actions = new Set(auditData.logs.map((l) => l.action));
    for (const expected of ['upload', 'share', 'view', 'share_updated', 'download', 'revoke', 'access_denied']) {
      assert.ok(actions.has(expected), `Audit trail missing action: ${expected}`);
    }

    const verifyRes = await apiFetch('/api/audit/verify', { cookie: aliceCookie });
    assert.equal(verifyRes.status, 200);
    const verifyData = await verifyRes.json();
    assert.equal(verifyData.verification.valid, true);
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal smoke test error:', err);
  process.exit(1);
});
