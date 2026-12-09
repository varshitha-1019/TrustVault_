import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp, seedAdminIfConfigured } from '../server/app.js';
import type { AppConfig } from '../server/config.js';
import { createDatabase } from '../server/db/index.js';
import { SqliteAdapter } from '../server/db/sqlite.js';
import type { DbAdapter } from '../server/db/types.js';
import { verifyAuditChain } from '../server/services/audit.js';

function makeTestConfig(overrides?: Partial<AppConfig>): AppConfig {
  return {
    port: 0,
    nodeEnv: 'test',
    isProduction: false,
    dataDir: './data-test',
    sessionTtlHours: 24,
    maxUploadBytes: 1024 * 1024, // 1 MB in tests for fast oversized upload test
    trustProxy: false,
    authRateLimitWindowMs: 60_000,
    authRateLimitMax: 25,
    adminSeed: {
      email: 'admin@trustvault.test',
      password: 'AdminPassword!123',
      name: 'Security Admin',
    },
    ...overrides,
  };
}

const CSRF = { 'X-Requested-With': 'TrustVault' };

describe('TrustVault Security Guarantees & Hardening (G1-G5)', () => {
  let db: DbAdapter;
  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    const config = makeTestConfig();
    db = await createDatabase(config, ':memory:');
    await seedAdminIfConfigured(db, config);
    app = createApp(db, config);
  });

  afterEach(async () => {
    await db.close();
  });

  async function signupUser(email: string, name: string, password = 'StrongPassword123!') {
    const agent = request.agent(app);
    const res = await agent
      .post('/api/auth/signup')
      .set(CSRF)
      .send({ email, name, password });
    expect(res.status).toBe(201);
    return {
      agent,
      user: res.body.user as { id: string; email: string; name: string; role: string },
    };
  }

  async function loginUser(email: string, password: string) {
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/login').set(CSRF).send({ email, password });
    expect(res.status).toBe(200);
    return {
      agent,
      user: res.body.user as { id: string; email: string; name: string; role: string },
    };
  }

  async function uploadDoc(
    agent: ReturnType<typeof request.agent>,
    filename: string,
    content: string | Buffer,
    contentType = 'text/plain',
    title?: string
  ) {
    const req = agent
      .post('/api/documents')
      .set(CSRF)
      .attach('file', Buffer.from(content), { filename, contentType });
    if (title) req.field('title', title);
    const res = await req;
    expect(res.status).toBe(201);
    return res.body.document as {
      id: string;
      title: string;
      mime_type: string;
      sha256: string;
    };
  }

  it('rejects mass assignment, enforces session expiry/tampering/logout, and sets security headers', async () => {
    // Mass assignment on signup must be rejected by zod .strict()
    const massAssign = await request(app)
      .post('/api/auth/signup')
      .set(CSRF)
      .send({
        email: 'mallory@company.com',
        name: 'Mallory',
        password: 'Password123!',
        role: 'admin',
      });
    expect(massAssign.status).toBe(400);

    // Valid signup always creates role='user'
    const agent = request.agent(app);
    const signupRes = await agent
      .post('/api/auth/signup')
      .set(CSRF)
      .send({
        email: 'mallory@company.com',
        name: 'Mallory',
        password: 'Password123!',
      });
    expect(signupRes.status).toBe(201);
    expect(signupRes.body.user.role).toBe('user');

    // Verify security headers
    const health = await request(app).get('/api/health');
    expect(health.headers['x-frame-options']).toBe('DENY');
    expect(health.headers['referrer-policy']).toBe('no-referrer');
    expect(health.headers['permissions-policy']).toContain('camera=()');
    expect(health.headers['x-content-type-options']).toBe('nosniff');

    const rawCookies = signupRes.headers['set-cookie'] as unknown as string[];
    const sessionCookie = rawCookies[0]!.split(';')[0]!;
    expect(rawCookies[0]).toContain('HttpOnly');
    expect(rawCookies[0]).toContain('SameSite=Lax');

    // Tampered cookie -> 401
    expect(
      (await request(app).get('/api/auth/me').set('Cookie', 'tv_session=tampered_token_xyz')).status
    ).toBe(401);

    // Expired session in DB -> 401
    await db.run('UPDATE sessions SET expires_at = ? WHERE user_id = ?', [
      '2000-01-01T00:00:00.000Z',
      signupRes.body.user.id,
    ]);
    expect((await request(app).get('/api/auth/me').set('Cookie', sessionCookie)).status).toBe(401);

    // Fresh login then logout invalidates cookie server-side
    const loginRes = await agent
      .post('/api/auth/login')
      .set(CSRF)
      .send({ email: 'mallory@company.com', password: 'Password123!' });
    const freshCookie = (loginRes.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
    expect((await agent.post('/api/auth/logout').set(CSRF)).status).toBe(200);
    expect((await request(app).get('/api/auth/me').set('Cookie', freshCookie)).status).toBe(401);
  });

  it('G1: returns identical 404 bodies for non-owner/non-shared/nonexistent/deleted and blocks unauth/tampered access', async () => {
    expect((await request(app).get('/api/documents/owned')).status).toBe(401);
    expect((await request(app).get('/api/documents/shared')).status).toBe(401);

    const alice = await signupUser('alice@company.com', 'Alice');
    const carol = await signupUser('carol@company.com', 'Carol');

    const doc = await uploadDoc(alice.agent, 'merger.txt', 'Top Secret Merger Plan');

    // Carol's lists never leak Alice's document
    expect((await carol.agent.get('/api/documents/owned')).body.documents).toHaveLength(0);
    expect((await carol.agent.get('/api/documents/shared')).body.documents).toHaveLength(0);

    const fakeUuid = '00000000-0000-0000-0000-000000000000';
    const alteredUuid = doc.id.slice(0, -1) + (doc.id.endsWith('0') ? '1' : '0');

    const notFoundRes = await carol.agent.get(`/api/documents/${fakeUuid}`);
    expect(notFoundRes.status).toBe(404);

    // Carol gets identical 404 body on view, download, share, audit, delete, and altered UUID
    const endpoints = [
      await carol.agent.get(`/api/documents/${doc.id}`),
      await carol.agent.get(`/api/documents/${doc.id}/view`),
      await carol.agent.get(`/api/documents/${doc.id}/download`),
      await carol.agent.get(`/api/documents/${doc.id}/shares`),
      await carol.agent
        .post(`/api/documents/${doc.id}/shares`)
        .set(CSRF)
        .send({ email: 'carol@company.com', permission: 'view' }),
      await carol.agent.delete(`/api/documents/${doc.id}/shares/${carol.user.id}`).set(CSRF),
      await carol.agent.get(`/api/documents/${doc.id}/audit`),
      await carol.agent.delete(`/api/documents/${doc.id}`).set(CSRF),
      await carol.agent.get(`/api/documents/${alteredUuid}`),
    ];

    for (const res of endpoints) {
      expect(res.status).toBe(404);
      expect(res.body).toEqual(notFoundRes.body);
    }
  });

  it('G2: revocation immediately terminates direct IDs, download links, and share tokens, and keeps old token dead on re-share', async () => {
    const alice = await signupUser('alice@company.com', 'Alice');
    const bob = await signupUser('bob@company.com', 'Bob');
    const carol = await signupUser('carol@company.com', 'Carol');

    const doc = await uploadDoc(alice.agent, 'roadmap.txt', '2027 Product Roadmap');

    const shareRes = await alice.agent
      .post(`/api/documents/${doc.id}/shares`)
      .set(CSRF)
      .send({ email: 'bob@company.com', permission: 'download' });
    expect(shareRes.status).toBe(201);
    const oldToken = shareRes.body.share.share_token as string;

    // Bob accesses via direct ID & share token
    expect((await bob.agent.get(`/api/documents/${doc.id}/view`)).status).toBe(200);
    expect((await bob.agent.get(`/api/documents/${doc.id}/download`)).status).toBe(200);
    expect((await bob.agent.get(`/api/shares/token/${oldToken}/view`)).status).toBe(200);
    expect((await bob.agent.get(`/api/shares/token/${oldToken}/download`)).status).toBe(200);

    // Carol using Bob's token gets identical 404
    expect((await carol.agent.get(`/api/shares/token/${oldToken}`)).status).toBe(404);
    expect((await carol.agent.get(`/api/shares/token/${oldToken}/view`)).status).toBe(404);

    // Alice revokes Bob
    const revokeRes = await alice.agent
      .delete(`/api/documents/${doc.id}/shares/${bob.user.id}`)
      .set(CSRF);
    expect(revokeRes.status).toBe(200);

    // Every path returns identical 404 immediately
    for (const res of [
      await bob.agent.get(`/api/documents/${doc.id}`),
      await bob.agent.get(`/api/documents/${doc.id}/view`),
      await bob.agent.get(`/api/documents/${doc.id}/download`),
      await bob.agent.get(`/api/shares/token/${oldToken}`),
      await bob.agent.get(`/api/shares/token/${oldToken}/view`),
      await bob.agent.get(`/api/shares/token/${oldToken}/download`),
    ]) {
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: 'Document not found' });
    }

    expect((await bob.agent.get('/api/documents/shared')).body.documents).toHaveLength(0);

    // Re-sharing generates a new token; old revoked token stays dead
    const reshareRes = await alice.agent
      .post(`/api/documents/${doc.id}/shares`)
      .set(CSRF)
      .send({ email: 'bob@company.com', permission: 'view' });
    expect(reshareRes.status).toBe(201);
    const newToken = reshareRes.body.share.share_token as string;
    expect(newToken).not.toBe(oldToken);

    expect((await bob.agent.get(`/api/shares/token/${oldToken}/view`)).status).toBe(404);
    expect((await bob.agent.get(`/api/shares/token/${newToken}/view`)).status).toBe(200);
  });

  it('G3: enforces view vs download permission levels and prevents sharee self-escalation', async () => {
    const alice = await signupUser('alice@company.com', 'Alice');
    const bob = await signupUser('bob@company.com', 'Bob');
    const carol = await signupUser('carol@company.com', 'Carol');

    const doc = await uploadDoc(alice.agent, 'salary-band.txt', 'Confidential Bands');

    const shareRes = await alice.agent
      .post(`/api/documents/${doc.id}/shares`)
      .set(CSRF)
      .send({ email: 'bob@company.com', permission: 'view' });
    const shareToken = shareRes.body.share.share_token as string;

    // VIEW: view 200, download 403
    expect((await bob.agent.get(`/api/documents/${doc.id}/view`)).status).toBe(200);
    expect((await bob.agent.get(`/api/shares/token/${shareToken}/view`)).status).toBe(200);
    expect((await bob.agent.get(`/api/documents/${doc.id}/download`)).status).toBe(403);
    expect((await bob.agent.get(`/api/shares/token/${shareToken}/download`)).status).toBe(403);

    // Bob at VIEW or DOWNLOAD cannot share, change permission, revoke, or delete
    expect(
      (
        await bob.agent
          .post(`/api/documents/${doc.id}/shares`)
          .set(CSRF)
          .send({ email: 'bob@company.com', permission: 'download' })
      ).status
    ).toBe(404);

    // Upgrade Bob to DOWNLOAD -> both 200
    const upgradeRes = await alice.agent
      .post(`/api/documents/${doc.id}/shares`)
      .set(CSRF)
      .send({ email: 'bob@company.com', permission: 'download' });
    expect(upgradeRes.status).toBe(200);
    expect((await bob.agent.get(`/api/documents/${doc.id}/view`)).status).toBe(200);
    expect((await bob.agent.get(`/api/documents/${doc.id}/download`)).status).toBe(200);

    // Even at DOWNLOAD, Bob cannot share, revoke, or delete
    expect(
      (
        await bob.agent
          .post(`/api/documents/${doc.id}/shares`)
          .set(CSRF)
          .send({ email: 'carol@company.com', permission: 'view' })
      ).status
    ).toBe(404);
    expect(
      (await bob.agent.delete(`/api/documents/${doc.id}/shares/${bob.user.id}`).set(CSRF)).status
    ).toBe(404);
    expect((await bob.agent.delete(`/api/documents/${doc.id}`).set(CSRF)).status).toBe(404);
  });

  it('G4: enforces owner/admin permissions, admin paginated audit & CSV export, and owner document audit', async () => {
    const alice = await signupUser('alice@company.com', 'Alice');
    const bob = await signupUser('bob@company.com', 'Bob');
    const carol = await signupUser('carol@company.com', 'Carol');
    const admin = await loginUser('admin@trustvault.test', 'AdminPassword!123');

    const doc = await uploadDoc(alice.agent, 'contract.pdf', '%PDF-1.4 sample', 'application/pdf');
    await alice.agent
      .post(`/api/documents/${doc.id}/shares`)
      .set(CSRF)
      .send({ email: 'bob@company.com', permission: 'view' });

    // Non-admins refused on /api/audit and /api/audit/export
    expect((await alice.agent.get('/api/audit')).status).toBe(403);
    expect((await alice.agent.get('/api/audit/export')).status).toBe(403);

    // Carol refused on document audit
    expect((await carol.agent.get(`/api/documents/${doc.id}/audit`)).status).toBe(404);

    // Owner Alice can read GET /api/documents/:id/audit
    const ownerDocAudit = await alice.agent.get(`/api/documents/${doc.id}/audit`);
    expect(ownerDocAudit.status).toBe(200);
    expect(ownerDocAudit.body.logs.length).toBeGreaterThanOrEqual(2);

    // Admin can list paginated/filtered audit & export CSV
    const adminAudit = await admin.agent.get('/api/audit?page=1&limit=5&action=share&user=bob');
    expect(adminAudit.status).toBe(200);
    expect(adminAudit.body.pagination.limit).toBe(5);
    expect(adminAudit.body.logs.length).toBe(1);

    const csvRes = await admin.agent.get('/api/audit/export?action=share');
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('bob@company.com');

    // Admin can revoke share & delete document per G4
    expect(
      (await admin.agent.delete(`/api/documents/${doc.id}/shares/${bob.user.id}`).set(CSRF)).status
    ).toBe(200);
    expect((await admin.agent.delete(`/api/documents/${doc.id}`).set(CSRF)).status).toBe(200);

    // Deleted document returns identical 404 to everyone
    expect((await alice.agent.get(`/api/documents/${doc.id}/download`)).status).toBe(404);
    expect((await bob.agent.get(`/api/documents/${doc.id}/view`)).status).toBe(404);

    // Audit trail survives deletion for owner & admin
    const auditAfterDel = await alice.agent.get(`/api/documents/${doc.id}/audit`);
    expect(auditAfterDel.status).toBe(200);
    expect(
      auditAfterDel.body.logs.some((l: { action: string }) => l.action === 'delete')
    ).toBe(true);
  });

  it('G5: enforces exact-once logging, DB trigger immutability, tamper detection via /verify, and 50 parallel writes', async () => {
    const alice = await signupUser('alice@company.com', 'Alice');
    const bob = await signupUser('bob@company.com', 'Bob');
    const doc = await uploadDoc(alice.agent, 'ledger.txt', 'Ledger payload');

    await alice.agent
      .post(`/api/documents/${doc.id}/shares`)
      .set(CSRF)
      .send({ email: 'bob@company.com', permission: 'download' });
    await bob.agent.get(`/api/documents/${doc.id}/view`);
    await bob.agent.get(`/api/documents/${doc.id}/download`);
    await alice.agent.delete(`/api/documents/${doc.id}/shares/${bob.user.id}`).set(CSRF);

    // 50 parallel actions (25 uploads + 25 views) keep the hash chain 100% valid
    const parallelDocs = await Promise.all(
      Array.from({ length: 25 }, (_, i) =>
        uploadDoc(alice.agent, `batch-${i}.txt`, `Batch content ${i}`)
      )
    );
    await Promise.all(
      parallelDocs.map((d) => alice.agent.get(`/api/documents/${d.id}/view`))
    );

    const verifyOk = await alice.agent.get('/api/audit/verify');
    expect(verifyOk.status).toBe(200);
    expect(verifyOk.body.verification.valid).toBe(true);
    expect(verifyOk.body.verification.checkedCount).toBeGreaterThanOrEqual(55);

    // Exactly one row per core action on `doc`
    const docAudit = await alice.agent.get(`/api/documents/${doc.id}/audit`);
    const actions = (docAudit.body.logs as Array<{ action: string }>).map((l) => l.action);
    expect(actions.filter((a) => a === 'upload')).toHaveLength(1);
    expect(actions.filter((a) => a === 'share')).toHaveLength(1);
    expect(actions.filter((a) => a === 'view')).toHaveLength(1);
    expect(actions.filter((a) => a === 'download')).toHaveLength(1);
    expect(actions.filter((a) => a === 'revoke')).toHaveLength(1);

    // App rejects PUT/PATCH/DELETE on /api/audit*
    expect((await alice.agent.put('/api/audit').set(CSRF)).status).toBe(405);
    expect((await alice.agent.patch('/api/audit').set(CSRF)).status).toBe(405);
    expect((await alice.agent.delete('/api/audit').set(CSRF)).status).toBe(405);

    // DB triggers reject UPDATE and DELETE
    await expect(db.run("UPDATE audit_logs SET action = 'hacked' WHERE seq = 3")).rejects.toThrow(
      /append-only/i
    );
    await expect(db.run('DELETE FROM audit_logs WHERE seq = 3')).rejects.toThrow(/append-only/i);

    // Simulate a DB superuser bypassing triggers: drop trigger, tamper row seq=3, verify /api/audit/verify catches seq=3
    if (db instanceof SqliteAdapter) {
      db.execRaw('DROP TRIGGER prevent_audit_update;');
      await db.run("UPDATE audit_logs SET action = 'tampered' WHERE seq = 3");
      const verifyTampered = await alice.agent.get('/api/audit/verify');
      expect(verifyTampered.status).toBe(200);
      expect(verifyTampered.body.verification.valid).toBe(false);
      expect(verifyTampered.body.verification.brokenAtSeq).toBe(3);

      const directCheck = await verifyAuditChain(db);
      expect(directCheck.valid).toBe(false);
      expect(directCheck.brokenAtSeq).toBe(3);
    }
  });

  it('extras: enforces 413 cap, magic-byte MIME sniffing, traversal sanitization, XSS neutralization, CSRF header, and rate limit', async () => {
    // Rate limit test with tighter config
    const limitedConfig = makeTestConfig({ authRateLimitMax: 3, authRateLimitWindowMs: 60_000 });
    const limitedDb = await createDatabase(limitedConfig, ':memory:');
    const limitedApp = createApp(limitedDb, limitedConfig);
    try {
      for (let i = 0; i < 3; i++) {
        const res = await request(limitedApp)
          .post('/api/auth/login')
          .set(CSRF)
          .send({ email: 'brute@company.com', password: 'wrong' });
        expect(res.status).toBe(401);
      }
      const rateLimited = await request(limitedApp)
        .post('/api/auth/login')
        .set(CSRF)
        .send({ email: 'brute@company.com', password: 'wrong' });
      expect(rateLimited.status).toBe(429);
    } finally {
      await limitedDb.close();
    }

    const alice = await signupUser('alice@company.com', 'Alice');

    // CSRF without X-Requested-With rejected
    const noCsrfHeader = await alice.agent
      .post('/api/documents')
      .attach('file', Buffer.from('hello'), 'hello.txt');
    expect(noCsrfHeader.status).toBe(403);

    // CSRF with mismatched Origin rejected
    const badOrigin = await alice.agent
      .post('/api/auth/logout')
      .set(CSRF)
      .set('Origin', 'https://evil.example');
    expect(badOrigin.status).toBe(403);

    // Oversized upload (> 1MB test cap) -> clean 413
    const oversized = await alice.agent
      .post('/api/documents')
      .set(CSRF)
      .attach('file', Buffer.alloc(1024 * 1024 + 128, 0x41), 'big.bin');
    expect(oversized.status).toBe(413);

    // Spoofed MIME: PDF bytes claiming image/png -> sniffed as application/pdf
    const spoofedPdf = await uploadDoc(
      alice.agent,
      'spoof.png',
      '%PDF-1.7\n1 0 obj',
      'image/png'
    );
    expect(spoofedPdf.mime_type).toBe('application/pdf');

    // Spoofed SVG claiming image/png -> sniffed as image/svg+xml & neutralized to text/plain on /view
    const spoofedSvg = await uploadDoc(
      alice.agent,
      'icon.png',
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      'image/png'
    );
    expect(spoofedSvg.mime_type).toBe('image/svg+xml');
    const svgView = await alice.agent.get(`/api/documents/${spoofedSvg.id}/view`);
    expect(svgView.status).toBe(200);
    expect(svgView.headers['content-type']).toContain('text/plain');
    expect(svgView.headers['content-security-policy']).toContain('sandbox');

    // Path traversal filename sanitized
    const traversal = await uploadDoc(alice.agent, '../../etc/passwd', 'safe-bytes');
    const dl = await alice.agent.get(`/api/documents/${traversal.id}/download`);
    expect(dl.status).toBe(200);
    expect(dl.headers['content-disposition']).toContain('filename="passwd"');
    expect(dl.headers['content-disposition']).not.toContain('..');
  });
});
