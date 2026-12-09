import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp, seedAdminIfConfigured } from '../server/app.js';
import type { AppConfig } from '../server/config.js';
import { createDatabase } from '../server/db/index.js';
import type { DbAdapter } from '../server/db/types.js';
import { verifyAuditChain } from '../server/services/audit.js';

function makeTestConfig(): AppConfig {
  return {
    port: 0,
    nodeEnv: 'test',
    isProduction: false,
    dataDir: './data-test',
    sessionTtlHours: 24,
    maxUploadBytes: 5 * 1024 * 1024,
    trustProxy: false,
    adminSeed: {
      email: 'admin@trustvault.test',
      password: 'AdminPassword!123',
      name: 'Security Admin',
    },
  };
}

describe('TrustVault Security Guarantees (G1-G5)', () => {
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
    const res = await agent.post('/api/auth/signup').send({ email, name, password });
    expect(res.status).toBe(201);
    return { agent, user: res.body.user as { id: string; email: string; name: string; role: string } };
  }

  async function loginUser(email: string, password: string) {
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/login').send({ email, password });
    expect(res.status).toBe(200);
    return { agent, user: res.body.user as { id: string; email: string; name: string; role: string } };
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
      .attach('file', Buffer.from(content), { filename, contentType });
    if (title) req.field('title', title);
    const res = await req;
    expect(res.status).toBe(201);
    return res.body.document as { id: string; title: string; sha256: string };
  }

  it('prevents privilege escalation on signup and revokes sessions server-side on logout', async () => {
    const agent = request.agent(app);
    const signupRes = await agent.post('/api/auth/signup').send({
      email: 'mallory@company.com',
      name: 'Mallory',
      password: 'Password123!',
      role: 'admin', // attempted mass-assignment
    });
    expect(signupRes.status).toBe(201);
    expect(signupRes.body.user.role).toBe('user');

    // Capture session cookie before logout
    const rawCookies = signupRes.headers['set-cookie'] as unknown as string[];
    expect(rawCookies?.length).toBeGreaterThan(0);
    const sessionCookie = rawCookies[0]!.split(';')[0]!;

    const meBefore = await agent.get('/api/auth/me');
    expect(meBefore.status).toBe(200);

    const logoutRes = await agent.post('/api/auth/logout');
    expect(logoutRes.status).toBe(200);

    // Replaying the old cookie directly must be rejected server-side
    const replayRes = await request(app).get('/api/auth/me').set('Cookie', sessionCookie);
    expect(replayRes.status).toBe(401);
  });

  it('G1: enforces private-by-default and blocks all unauthorized access across all endpoints', async () => {
    // Unauthenticated access rejected
    const unauth = await request(app).get('/api/documents/owned');
    expect(unauth.status).toBe(401);

    const alice = await signupUser('alice@company.com', 'Alice');
    const eve = await signupUser('eve@company.com', 'Eve');

    const secretDoc = await uploadDoc(alice.agent, 'merger.txt', 'Top Secret Merger Plan');

    // Private by default
    const eveShared = await eve.agent.get('/api/documents/shared');
    expect(eveShared.status).toBe(200);
    expect(eveShared.body.documents).toHaveLength(0);

    // Guessing or calling document ID directly must be refused on server
    expect((await eve.agent.get(`/api/documents/${secretDoc.id}`)).status).toBe(403);
    expect((await eve.agent.get(`/api/documents/${secretDoc.id}/view`)).status).toBe(403);
    expect((await eve.agent.get(`/api/documents/${secretDoc.id}/download`)).status).toBe(403);
    expect((await eve.agent.get(`/api/audit/document/${secretDoc.id}`)).status).toBe(403);

    // Nonexistent UUID returns 404
    expect((await eve.agent.get('/api/documents/00000000-0000-0000-0000-000000000000')).status).toBe(
      404
    );
  });

  it('G2: revocation immediately terminates direct ID access, download links, and share tokens', async () => {
    const alice = await signupUser('alice@company.com', 'Alice');
    const bob = await signupUser('bob@company.com', 'Bob');
    const charlie = await signupUser('charlie@company.com', 'Charlie');

    const doc = await uploadDoc(alice.agent, 'roadmap.txt', '2027 Product Roadmap');

    const shareRes = await alice.agent
      .post(`/api/documents/${doc.id}/shares`)
      .send({ email: 'bob@company.com', permission: 'download' });
    expect(shareRes.status).toBe(201);
    const shareToken = shareRes.body.share.share_token as string;

    // Bob can access via direct ID and share token
    expect((await bob.agent.get(`/api/documents/${doc.id}/view`)).status).toBe(200);
    expect((await bob.agent.get(`/api/documents/${doc.id}/download`)).status).toBe(200);
    expect((await bob.agent.get(`/api/shares/token/${shareToken}/view`)).status).toBe(200);
    expect((await bob.agent.get(`/api/shares/token/${shareToken}/download`)).status).toBe(200);

    // G1 extra: Charlie cannot hijack Bob's share token
    expect((await charlie.agent.get(`/api/shares/token/${shareToken}`)).status).toBe(403);
    expect((await charlie.agent.get(`/api/shares/token/${shareToken}/view`)).status).toBe(403);

    // Owner revokes Bob immediately
    const revokeRes = await alice.agent.delete(`/api/documents/${doc.id}/shares/${bob.user.id}`);
    expect(revokeRes.status).toBe(200);

    // Every single path is immediately refused for Bob
    expect((await bob.agent.get(`/api/documents/${doc.id}`)).status).toBe(403);
    expect((await bob.agent.get(`/api/documents/${doc.id}/view`)).status).toBe(403);
    expect((await bob.agent.get(`/api/documents/${doc.id}/download`)).status).toBe(403);
    expect((await bob.agent.get(`/api/shares/token/${shareToken}`)).status).toBe(403);
    expect((await bob.agent.get(`/api/shares/token/${shareToken}/view`)).status).toBe(403);
    expect((await bob.agent.get(`/api/shares/token/${shareToken}/download`)).status).toBe(403);

    const bobSharedAfter = await bob.agent.get('/api/documents/shared');
    expect(bobSharedAfter.body.documents).toHaveLength(0);

    // Re-sharing generates a new token; the old revoked token stays permanently invalid
    const reshareRes = await alice.agent
      .post(`/api/documents/${doc.id}/shares`)
      .send({ email: 'bob@company.com', permission: 'view' });
    expect(reshareRes.status).toBe(201);
    const newToken = reshareRes.body.share.share_token as string;
    expect(newToken).not.toBe(shareToken);
    expect((await bob.agent.get(`/api/shares/token/${shareToken}/view`)).status).toBe(403);
    expect((await bob.agent.get(`/api/shares/token/${newToken}/view`)).status).toBe(200);
  });

  it('G3: enforces view vs download permission levels strictly on the server', async () => {
    const alice = await signupUser('alice@company.com', 'Alice');
    const bob = await signupUser('bob@company.com', 'Bob');
    const charlie = await signupUser('charlie@company.com', 'Charlie');

    const doc = await uploadDoc(alice.agent, 'salary-band.txt', 'Confidential Bands');

    const shareRes = await alice.agent
      .post(`/api/documents/${doc.id}/shares`)
      .send({ email: 'bob@company.com', permission: 'view' });
    const shareToken = shareRes.body.share.share_token as string;

    // View succeeds, download is refused on both direct and token routes
    const meta = await bob.agent.get(`/api/documents/${doc.id}`);
    expect(meta.status).toBe(200);
    expect(meta.body.accessLevel).toBe('view');

    const viewRes = await bob.agent.get(`/api/documents/${doc.id}/view`);
    expect(viewRes.status).toBe(200);
    expect(viewRes.text).toBe('Confidential Bands');
    expect(viewRes.headers['cache-control']).toContain('no-store');
    expect(viewRes.headers['etag']).toBeUndefined();

    expect((await bob.agent.get(`/api/documents/${doc.id}/download`)).status).toBe(403);
    expect((await bob.agent.get(`/api/shares/token/${shareToken}/download`)).status).toBe(403);

    // View-only user cannot upgrade their own permission or share with others
    const selfUpgrade = await bob.agent
      .post(`/api/documents/${doc.id}/shares`)
      .send({ email: 'bob@company.com', permission: 'download' });
    expect(selfUpgrade.status).toBe(403);

    const shareForward = await bob.agent
      .post(`/api/documents/${doc.id}/shares`)
      .send({ email: 'charlie@company.com', permission: 'view' });
    expect(shareForward.status).toBe(403);

    // Owner upgrades Bob to download
    const upgradeRes = await alice.agent
      .post(`/api/documents/${doc.id}/shares`)
      .send({ email: 'bob@company.com', permission: 'download' });
    expect(upgradeRes.status).toBe(200);

    const dlRes = await bob.agent.get(`/api/documents/${doc.id}/download`);
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers['content-disposition']).toContain('attachment');

    // Owner downgrades Bob back to view; download stops working immediately
    await alice.agent
      .post(`/api/documents/${doc.id}/shares`)
      .send({ email: 'bob@company.com', permission: 'view' });
    expect((await bob.agent.get(`/api/documents/${doc.id}/download`)).status).toBe(403);
  });

  it('G4: restricts share, revoke, delete, and document audit log to owner (or admin)', async () => {
    const alice = await signupUser('alice@company.com', 'Alice');
    const bob = await signupUser('bob@company.com', 'Bob');
    const charlie = await signupUser('charlie@company.com', 'Charlie');
    const admin = await loginUser('admin@trustvault.test', 'AdminPassword!123');

    const doc = await uploadDoc(alice.agent, 'contract.pdf', '%PDF-1.4 fake pdf', 'application/pdf');

    // Grant Bob full download access
    await alice.agent
      .post(`/api/documents/${doc.id}/shares`)
      .send({ email: 'bob@company.com', permission: 'download' });

    // Even a download-authorized colleague cannot list shares, share, revoke, delete, or read audit
    expect((await bob.agent.get(`/api/documents/${doc.id}/shares`)).status).toBe(403);
    expect(
      (
        await bob.agent
          .post(`/api/documents/${doc.id}/shares`)
          .send({ email: 'charlie@company.com', permission: 'view' })
      ).status
    ).toBe(403);
    expect((await bob.agent.delete(`/api/documents/${doc.id}/shares/${bob.user.id}`)).status).toBe(403);
    expect((await bob.agent.delete(`/api/documents/${doc.id}`)).status).toBe(403);
    expect((await bob.agent.get(`/api/audit/document/${doc.id}`)).status).toBe(403);

    // Stranger Charlie is also refused
    expect((await charlie.agent.delete(`/api/documents/${doc.id}`)).status).toBe(403);

    // Admin can inspect the document's audit trail
    const adminAudit = await admin.agent.get(`/api/audit/document/${doc.id}`);
    expect(adminAudit.status).toBe(200);
    expect(adminAudit.body.logs.length).toBeGreaterThan(0);

    // Owner deletes the document; blobs are purged and document becomes 404, while audit log remains
    const delRes = await alice.agent.delete(`/api/documents/${doc.id}`);
    expect(delRes.status).toBe(200);
    expect((await alice.agent.get(`/api/documents/${doc.id}/download`)).status).toBe(404);
    expect((await bob.agent.get(`/api/documents/${doc.id}/view`)).status).toBe(404);

    const ownerAuditAfterDelete = await alice.agent.get(`/api/audit/document/${doc.id}`);
    expect(ownerAuditAfterDelete.status).toBe(200);
    expect(
      ownerAuditAfterDelete.body.logs.some((l: { action: string }) => l.action === 'delete')
    ).toBe(true);
  });

  it('G5: records complete, exact-once, append-only hash-chained audit trail', async () => {
    const alice = await signupUser('alice@company.com', 'Alice');
    await alice.agent.post('/api/auth/logout');
    const aliceRelogin = await loginUser('alice@company.com', 'StrongPassword123!');
    const bob = await signupUser('bob@company.com', 'Bob');

    const doc = await uploadDoc(aliceRelogin.agent, 'audit-target.txt', 'Audit payload');

    await aliceRelogin.agent
      .post(`/api/documents/${doc.id}/shares`)
      .send({ email: 'bob@company.com', permission: 'download' });

    await bob.agent.get(`/api/documents/${doc.id}/view`);
    await bob.agent.get(`/api/documents/${doc.id}/download`);

    await aliceRelogin.agent.delete(`/api/documents/${doc.id}/shares/${bob.user.id}`);

    const auditRes = await aliceRelogin.agent.get(`/api/audit/document/${doc.id}`);
    expect(auditRes.status).toBe(200);
    const actions = (auditRes.body.logs as Array<{ action: string; actor_email: string }>).map(
      (l) => `${l.action}:${l.actor_email}`
    );

    // Exactly one entry per action
    expect(actions.filter((a) => a === 'upload:alice@company.com')).toHaveLength(1);
    expect(actions.filter((a) => a === 'share:alice@company.com')).toHaveLength(1);
    expect(actions.filter((a) => a === 'view:bob@company.com')).toHaveLength(1);
    expect(actions.filter((a) => a === 'download:bob@company.com')).toHaveLength(1);
    expect(actions.filter((a) => a === 'revoke:alice@company.com')).toHaveLength(1);

    // Global audit trail includes Alice's login event and valid hash chain
    const myAudit = await aliceRelogin.agent.get('/api/audit');
    expect(myAudit.status).toBe(200);
    expect(myAudit.body.verification.valid).toBe(true);
    expect(myAudit.body.logs.some((l: { action: string }) => l.action === 'login')).toBe(true);

    // App rejects any edit/delete HTTP attempts on audit logs
    expect((await aliceRelogin.agent.put('/api/audit')).status).toBe(405);
    expect((await aliceRelogin.agent.patch('/api/audit')).status).toBe(405);
    expect((await aliceRelogin.agent.delete('/api/audit')).status).toBe(405);

    // Database triggers block direct UPDATE and DELETE on audit_logs
    await expect(
      db.run("UPDATE audit_logs SET action = 'tampered' WHERE seq = 1")
    ).rejects.toThrow(/append-only/i);
    await expect(db.run('DELETE FROM audit_logs WHERE seq = 1')).rejects.toThrow(/append-only/i);

    const chainCheck = await verifyAuditChain(db);
    expect(chainCheck.valid).toBe(true);
    expect(chainCheck.checkedCount).toBeGreaterThanOrEqual(8);
  });

  it('neutralizes stored XSS on inline view and blocks cross-origin state mutations', async () => {
    const alice = await signupUser('alice@company.com', 'Alice');

    const xssDoc = await uploadDoc(
      alice.agent,
      'evil.html',
      '<script>fetch("/api/documents/owned")</script>',
      'text/html'
    );

    const viewRes = await alice.agent.get(`/api/documents/${xssDoc.id}/view`);
    expect(viewRes.status).toBe(200);
    expect(viewRes.headers['content-type']).toContain('text/plain');
    expect(viewRes.headers['content-security-policy']).toContain('sandbox');
    expect(viewRes.headers['x-content-type-options']).toBe('nosniff');

    // Cross-origin POST with mismatched Origin header is rejected (CSRF guard)
    const csrfAttempt = await alice.agent
      .post(`/api/documents/${xssDoc.id}/shares`)
      .set('Origin', 'https://attacker.evil')
      .send({ email: 'bob@company.com', permission: 'view' });
    expect(csrfAttempt.status).toBe(403);
  });

  it('sanitizes traversal filenames, logs failed logins, and enforces admin-only global trail', async () => {
    const alice = await signupUser('alice@company.com', 'Alice');
    const admin = await loginUser('admin@trustvault.test', 'AdminPassword!123');

    // Failed login attempt records login_failed and returns 401
    const badLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alice@company.com', password: 'WrongPassword!' });
    expect(badLogin.status).toBe(401);

    // Path traversal filename is sanitized in metadata and Content-Disposition
    const doc = await uploadDoc(alice.agent, '../../etc/passwd', 'not-passwd-content');
    const dlRes = await alice.agent.get(`/api/documents/${doc.id}/download`);
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers['content-disposition']).toContain('filename="passwd"');
    expect(dlRes.headers['content-disposition']).not.toContain('..');

    // Ordinary user only sees their own document & auth events in /api/audit, never admin's events
    const aliceAudit = await alice.agent.get('/api/audit');
    expect(aliceAudit.status).toBe(200);
    expect(
      (aliceAudit.body.logs as Array<{ actor_email: string }>).some(
        (l) => l.actor_email === 'admin@trustvault.test'
      )
    ).toBe(false);

    // Admin sees system-wide events including failed login
    const adminAudit = await admin.agent.get('/api/audit');
    expect(adminAudit.status).toBe(200);
    expect(
      (adminAudit.body.logs as Array<{ action: string }>).some(
        (l) => l.action === 'login_failed'
      )
    ).toBe(true);
  });
});
