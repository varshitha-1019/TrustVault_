import crypto from 'node:crypto';
import { SignJWT } from 'jose';
import { Pool } from 'pg';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp, seedAdminIfConfigured } from '../server/app.js';
import { validateProductionConfig, type AppConfig } from '../server/config.js';
import { createDatabase } from '../server/db/index.js';
import { PostgresAdapter } from '../server/db/postgres.js';
import { SqliteAdapter } from '../server/db/sqlite.js';
import type { DbAdapter } from '../server/db/types.js';
import { verifyAuditChain } from '../server/services/audit.js';
import { clearTestMailOutbox, getTestMailOutbox } from '../server/services/mail.js';

const IS_PG_SUITE = process.env.TEST_PG === 'true';
const PG_URL =
  process.env.DATABASE_URL?.trim() || 'postgres://postgres:postgres@localhost:5432/trustvault';
const TEST_JWT_SECRET = 'test-jwt-secret-must-be-at-least-32-bytes-long!';

function makeTestConfig(overrides?: Partial<AppConfig>): AppConfig {
  return {
    port: 0,
    nodeEnv: 'test',
    isProduction: false,
    dataDir: './data-test',
    databaseUrl: IS_PG_SUITE ? PG_URL : undefined,
    jwtSecret: TEST_JWT_SECRET,
    sessionTtlHours: 8,
    maxUploadBytes: 1024 * 1024, // 1 MB in tests for fast oversized upload test
    trustProxy: false,
    authRateLimitWindowMs: 60_000,
    authRateLimitMax: 25,
    emailProvider: 'test',
    emailProviderConfigured: true,
    emailVerification: false,
    adminSeed: {
      email: 'admin@trustvault.test',
      password: 'AdminPassword!123',
      name: 'Security Admin',
    },
    ...overrides,
  };
}

const CSRF = { 'X-Requested-With': 'TrustVault' };

describe(`TrustVault Security Guarantees & Hardening [${IS_PG_SUITE ? 'postgres' : 'sqlite'}]`, () => {
  let db: DbAdapter;
  let app: ReturnType<typeof createApp>;
  let pgSchema: string | undefined;

  beforeEach(async () => {
    clearTestMailOutbox();
    const config = makeTestConfig();
    if (IS_PG_SUITE) {
      pgSchema = `tv_test_${crypto.randomBytes(6).toString('hex')}`;
      const pgAdapter = new PostgresAdapter(PG_URL, pgSchema);
      await pgAdapter.init();
      // Verify idempotency of migrations/init
      await pgAdapter.init();
      db = pgAdapter;
    } else {
      db = await createDatabase(config, ':memory:');
      await db.init();
    }
    await seedAdminIfConfigured(db, config);
    app = createApp(db, config);
  });

  afterEach(async () => {
    if (db) {
      await db.close();
    }
    if (IS_PG_SUITE && pgSchema && db) {
      const cleanup = new Pool({ connectionString: PG_URL });
      try {
        await cleanup.query(`DROP SCHEMA IF EXISTS "${pgSchema}" CASCADE`);
      } finally {
        await cleanup.end();
      }
      pgSchema = undefined;
    }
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

    const health = await request(app).get('/api/health');
    expect(health.headers['x-frame-options']).toBe('DENY');
    expect(health.headers['referrer-policy']).toBe('no-referrer');
    expect(health.headers['permissions-policy']).toContain('camera=()');
    expect(health.headers['x-content-type-options']).toBe('nosniff');

    const rawCookies = signupRes.headers['set-cookie'] as unknown as string[];
    const sessionCookie = rawCookies[0]!.split(';')[0]!;
    expect(rawCookies[0]).toContain('HttpOnly');
    expect(rawCookies[0]).toContain('SameSite=Lax');

    expect(
      (await request(app).get('/api/auth/me').set('Cookie', 'tv_session=tampered_token_xyz')).status
    ).toBe(401);

    await db.run('UPDATE sessions SET expires_at = ? WHERE user_id = ?', [
      '2000-01-01T00:00:00.000Z',
      signupRes.body.user.id,
    ]);
    expect((await request(app).get('/api/auth/me').set('Cookie', sessionCookie)).status).toBe(401);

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

    expect((await carol.agent.get('/api/documents/owned')).body.documents).toHaveLength(0);
    expect((await carol.agent.get('/api/documents/shared')).body.documents).toHaveLength(0);

    const fakeUuid = '00000000-0000-0000-0000-000000000000';
    const alteredUuid = doc.id.slice(0, -1) + (doc.id.endsWith('0') ? '1' : '0');

    const notFoundRes = await carol.agent.get(`/api/documents/${fakeUuid}`);
    expect(notFoundRes.status).toBe(404);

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

    expect((await bob.agent.get(`/api/documents/${doc.id}/view`)).status).toBe(200);
    expect((await bob.agent.get(`/api/documents/${doc.id}/download`)).status).toBe(200);
    expect((await bob.agent.get(`/api/shares/token/${oldToken}/view`)).status).toBe(200);
    expect((await bob.agent.get(`/api/shares/token/${oldToken}/download`)).status).toBe(200);

    expect((await carol.agent.get(`/api/shares/token/${oldToken}`)).status).toBe(404);
    expect((await carol.agent.get(`/api/shares/token/${oldToken}/view`)).status).toBe(404);

    const revokeRes = await alice.agent
      .delete(`/api/documents/${doc.id}/shares/${bob.user.id}`)
      .set(CSRF);
    expect(revokeRes.status).toBe(200);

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

    expect((await bob.agent.get(`/api/documents/${doc.id}/view`)).status).toBe(200);
    expect((await bob.agent.get(`/api/shares/token/${shareToken}/view`)).status).toBe(200);
    expect((await bob.agent.get(`/api/documents/${doc.id}/download`)).status).toBe(403);
    expect((await bob.agent.get(`/api/shares/token/${shareToken}/download`)).status).toBe(403);

    expect(
      (
        await bob.agent
          .post(`/api/documents/${doc.id}/shares`)
          .set(CSRF)
          .send({ email: 'bob@company.com', permission: 'download' })
      ).status
    ).toBe(404);

    const upgradeRes = await alice.agent
      .post(`/api/documents/${doc.id}/shares`)
      .set(CSRF)
      .send({ email: 'bob@company.com', permission: 'download' });
    expect(upgradeRes.status).toBe(200);
    expect((await bob.agent.get(`/api/documents/${doc.id}/view`)).status).toBe(200);
    expect((await bob.agent.get(`/api/documents/${doc.id}/download`)).status).toBe(200);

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

    expect((await alice.agent.get('/api/audit')).status).toBe(403);
    expect((await alice.agent.get('/api/audit/export')).status).toBe(403);
    expect((await carol.agent.get(`/api/documents/${doc.id}/audit`)).status).toBe(404);

    const ownerDocAudit = await alice.agent.get(`/api/documents/${doc.id}/audit`);
    expect(ownerDocAudit.status).toBe(200);
    expect(ownerDocAudit.body.logs.length).toBeGreaterThanOrEqual(2);

    const adminAudit = await admin.agent.get('/api/audit?page=1&limit=5&action=share&user=bob');
    expect(adminAudit.status).toBe(200);
    expect(adminAudit.body.pagination.limit).toBe(5);
    expect(adminAudit.body.logs.length).toBe(1);

    const csvRes = await admin.agent.get('/api/audit/export?action=share');
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('bob@company.com');

    expect(
      (await admin.agent.delete(`/api/documents/${doc.id}/shares/${bob.user.id}`).set(CSRF)).status
    ).toBe(200);
    expect((await admin.agent.delete(`/api/documents/${doc.id}`).set(CSRF)).status).toBe(200);

    expect((await alice.agent.get(`/api/documents/${doc.id}/download`)).status).toBe(404);
    expect((await bob.agent.get(`/api/documents/${doc.id}/view`)).status).toBe(404);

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
    await Promise.all(parallelDocs.map((d) => alice.agent.get(`/api/documents/${d.id}/view`)));

    const verifyOk = await alice.agent.get('/api/audit/verify');
    expect(verifyOk.status).toBe(200);
    expect(verifyOk.body.verification.valid).toBe(true);
    expect(verifyOk.body.verification.checkedCount).toBeGreaterThanOrEqual(55);

    const docAudit = await alice.agent.get(`/api/documents/${doc.id}/audit`);
    const actions = (docAudit.body.logs as Array<{ action: string }>).map((l) => l.action);
    expect(actions.filter((a) => a === 'upload')).toHaveLength(1);
    expect(actions.filter((a) => a === 'share')).toHaveLength(1);
    expect(actions.filter((a) => a === 'view')).toHaveLength(1);
    expect(actions.filter((a) => a === 'download')).toHaveLength(1);
    expect(actions.filter((a) => a === 'revoke')).toHaveLength(1);

    expect((await alice.agent.put('/api/audit').set(CSRF)).status).toBe(405);
    expect((await alice.agent.patch('/api/audit').set(CSRF)).status).toBe(405);
    expect((await alice.agent.delete('/api/audit').set(CSRF)).status).toBe(405);

    await expect(db.run("UPDATE audit_logs SET action = 'hacked' WHERE seq = 3")).rejects.toThrow(
      /append-only/i
    );
    await expect(db.run('DELETE FROM audit_logs WHERE seq = 3')).rejects.toThrow(/append-only/i);

    if (db instanceof PostgresAdapter) {
      await expect(db.run('TRUNCATE TABLE audit_logs')).rejects.toThrow(/append-only/i);

      // Superuser trigger-bypass tamper simulation
      await db.execRaw('DROP TRIGGER prevent_audit_update ON audit_logs;');
      await db.run("UPDATE audit_logs SET action = 'tampered' WHERE seq = 3");
      const verifyTampered = await alice.agent.get('/api/audit/verify');
      expect(verifyTampered.status).toBe(200);
      expect(verifyTampered.body.verification.valid).toBe(false);
      expect(verifyTampered.body.verification.brokenAtSeq).toBe(3);
    } else if (db instanceof SqliteAdapter) {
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

  if (IS_PG_SUITE) {
    it('Postgres REVOKE role hardening blocks UPDATE, DELETE, and TRUNCATE on audit_logs', async () => {
      const roleName = `tv_app_${crypto.randomBytes(4).toString('hex')}`;
      const rolePass = 'RestrictedRole!2026';
      const pgDb = db as PostgresAdapter;

      await pgDb.execRaw(`
        DO $$
        BEGIN
          IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${roleName}') THEN
            CREATE ROLE ${roleName} LOGIN PASSWORD '${rolePass}';
          END IF;
        END $$;
        GRANT USAGE ON SCHEMA "${pgSchema}" TO ${roleName};
        GRANT SELECT, INSERT ON TABLE "${pgSchema}".audit_logs TO ${roleName};
        REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "${pgSchema}".audit_logs FROM ${roleName};
        GRANT USAGE, SELECT ON SEQUENCE "${pgSchema}".audit_logs_seq_seq TO ${roleName};
      `);

      const restrictedUrl = new URL(PG_URL);
      restrictedUrl.username = roleName;
      restrictedUrl.password = rolePass;

      const restrictedPool = new Pool({
        connectionString: restrictedUrl.toString(),
        options: `-c search_path=${pgSchema}`,
      });

      try {
        await expect(
          restrictedPool.query("UPDATE audit_logs SET action = 'tampered' WHERE seq = 1")
        ).rejects.toThrow(/permission denied/i);
        await expect(restrictedPool.query('DELETE FROM audit_logs WHERE seq = 1')).rejects.toThrow(
          /permission denied/i
        );
        await expect(restrictedPool.query('TRUNCATE TABLE audit_logs')).rejects.toThrow(
          /permission denied/i
        );
      } finally {
        await restrictedPool.end();
        await pgDb.execRaw(`
          REVOKE ALL ON ALL TABLES IN SCHEMA "${pgSchema}" FROM ${roleName};
          REVOKE ALL ON ALL SEQUENCES IN SCHEMA "${pgSchema}" FROM ${roleName};
          REVOKE USAGE ON SCHEMA "${pgSchema}" FROM ${roleName};
          DROP ROLE IF EXISTS ${roleName};
        `);
      }
    });
  }

  it('extras: enforces 413 cap, magic-byte MIME sniffing, traversal sanitization, XSS neutralization, SQLi safety, CSRF, and rate limit', async () => {
    const limitedConfig = makeTestConfig({ authRateLimitMax: 3, authRateLimitWindowMs: 60_000 });
    const limitedSchema = IS_PG_SUITE ? `tv_rl_${crypto.randomBytes(5).toString('hex')}` : undefined;
    const limitedDb = IS_PG_SUITE
      ? new PostgresAdapter(PG_URL, limitedSchema)
      : await createDatabase(limitedConfig, ':memory:');
    await limitedDb.init();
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
      if (IS_PG_SUITE && limitedSchema) {
        const cleanup = new Pool({ connectionString: PG_URL });
        await cleanup.query(`DROP SCHEMA IF EXISTS "${limitedSchema}" CASCADE`);
        await cleanup.end();
      }
    }

    const alice = await signupUser('alice@company.com', 'Alice');

    // SQL injection payload in login & query filters stays parameterized and safe
    const sqliLogin = await request(app)
      .post('/api/auth/login')
      .set(CSRF)
      .send({ email: "admin@trustvault.test' OR '1'='1", password: "' OR '1'='1" });
    expect([400, 401]).toContain(sqliLogin.status);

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

  it('production startup checks refuse missing DATABASE_URL, APP_ORIGIN, weak JWT_SECRET, or weak ADMIN_PASSWORD and honor proxy CSRF', async () => {
    const baseProd: AppConfig = {
      ...makeTestConfig(),
      nodeEnv: 'production',
      isProduction: true,
      databaseUrl: 'postgres://user:pass@host:5432/trustvault',
      appOrigin: 'https://trustvault.onrender.com',
      jwtSecret: 'prod-jwt-secret-key-must-be-at-least-32-chars!',
      trustProxy: 1,
      emailProvider: 'none',
      emailProviderConfigured: false,
      emailVerification: false,
      adminSeed: {
        email: 'admin@trustvault.com',
        password: 'V@ult-K3y-2026!#99',
        name: 'Admin',
      },
    };

    expect(() => validateProductionConfig(baseProd)).not.toThrow();
    expect(() => validateProductionConfig({ ...baseProd, databaseUrl: undefined })).toThrow(
      /DATABASE_URL/
    );
    expect(() => validateProductionConfig({ ...baseProd, appOrigin: undefined })).toThrow(
      /APP_ORIGIN/
    );
    expect(() => validateProductionConfig({ ...baseProd, jwtSecret: 'too-short' })).toThrow(
      /JWT_SECRET/
    );
    expect(() =>
      validateProductionConfig({
        ...baseProd,
        adminSeed: { ...baseProd.adminSeed!, password: 'weak' },
      })
    ).toThrow(/ADMIN_PASSWORD/);

    // Proxy-aware APP_ORIGIN CSRF guard test
    const proxyApp = createApp(db, baseProd);
    const okProxyRes = await request(proxyApp)
      .post('/api/auth/login')
      .set(CSRF)
      .set('Origin', 'https://trustvault.onrender.com')
      .set('X-Forwarded-Host', 'trustvault.onrender.com')
      .set('X-Forwarded-Proto', 'https')
      .send({ email: 'nobody@trustvault.com', password: 'wrongpassword' });
    expect(okProxyRes.status).toBe(401); // Passed CSRF guard, reached auth handler

    const badProxyRes = await request(proxyApp)
      .post('/api/auth/login')
      .set(CSRF)
      .set('Origin', 'https://attacker.onrender.com')
      .send({ email: 'nobody@trustvault.com', password: 'wrongpassword' });
    expect(badProxyRes.status).toBe(403);
  });

  it('enforces live share expiry across view/download/token, allows owner extension, blocks sharee escalation, and preserves audit chain', async () => {
    const alice = await signupUser('alice@company.com', 'Alice');
    const bob = await signupUser('bob@company.com', 'Bob');
    const carol = await signupUser('carol@company.com', 'Carol');

    const docNever = await uploadDoc(alice.agent, 'never-expires.txt', 'Always valid');
    const docTimed = await uploadDoc(alice.agent, 'timed-brief.txt', 'Time-limited brief');

    // Never-expiring share works as before
    const neverRes = await alice.agent
      .post(`/api/documents/${docNever.id}/shares`)
      .set(CSRF)
      .send({ email: 'bob@company.com', permission: 'view' });
    expect(neverRes.status).toBe(201);
    expect(neverRes.body.share.expires_at).toBeNull();
    expect((await bob.agent.get(`/api/documents/${docNever.id}/view`)).status).toBe(200);

    // Not-yet-expired share works on view & token, enforces view-only 403 on download
    const futureIso = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const futureRes = await alice.agent
      .post(`/api/documents/${docTimed.id}/shares`)
      .set(CSRF)
      .send({ email: 'bob@company.com', permission: 'view', expiresAt: futureIso });
    expect(futureRes.status).toBe(201);
    expect(futureRes.body.share.expires_at).toBe(futureIso);
    const timedToken = futureRes.body.share.share_token as string;

    expect((await bob.agent.get(`/api/documents/${docTimed.id}/view`)).status).toBe(200);
    expect((await bob.agent.get(`/api/shares/token/${timedToken}/view`)).status).toBe(200);
    expect((await bob.agent.get(`/api/documents/${docTimed.id}/download`)).status).toBe(403);

    // Sharee cannot extend or modify expiry
    const bobExtendRes = await bob.agent
      .post(`/api/documents/${docTimed.id}/shares`)
      .set(CSRF)
      .send({
        email: 'bob@company.com',
        permission: 'download',
        expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      });
    expect(bobExtendRes.status).toBe(404);

    // Expired share gets uniform 404 on direct ID, view, download, and share token
    const pastIso = new Date(Date.now() - 10_000).toISOString();
    const expireUpdateRes = await alice.agent
      .post(`/api/documents/${docTimed.id}/shares`)
      .set(CSRF)
      .send({ email: 'bob@company.com', permission: 'download', expiresAt: pastIso });
    expect(expireUpdateRes.status).toBe(200);

    const expectedNotFound = (await carol.agent.get(`/api/documents/${docTimed.id}`)).body;
    for (const res of [
      await bob.agent.get(`/api/documents/${docTimed.id}`),
      await bob.agent.get(`/api/documents/${docTimed.id}/view`),
      await bob.agent.get(`/api/documents/${docTimed.id}/download`),
      await bob.agent.get(`/api/shares/token/${timedToken}`),
      await bob.agent.get(`/api/shares/token/${timedToken}/view`),
      await bob.agent.get(`/api/shares/token/${timedToken}/download`),
    ]) {
      expect(res.status).toBe(404);
      expect(res.body).toEqual(expectedNotFound);
    }

    // Expired share is hidden from Bob's shared list and Alice's active_shares_count
    const bobSharedIds = (await bob.agent.get('/api/documents/shared')).body.documents.map(
      (d: { document_id: string }) => d.document_id
    );
    expect(bobSharedIds).toEqual([docNever.id]);

    const aliceOwnedTimed = (await alice.agent.get('/api/documents/owned')).body.documents.find(
      (d: { id: string }) => d.id === docTimed.id
    );
    expect(aliceOwnedTimed.active_shares_count).toBe(0);

    // Owner extends expiry -> access immediately works again
    const extendedIso = new Date(Date.now() + 7200 * 1000).toISOString();
    const extendRes = await alice.agent
      .post(`/api/documents/${docTimed.id}/shares`)
      .set(CSRF)
      .send({ email: 'bob@company.com', permission: 'download', expiresAt: extendedIso });
    expect(extendRes.status).toBe(200);
    expect(extendRes.body.share.expires_at).toBe(extendedIso);
    expect((await bob.agent.get(`/api/documents/${docTimed.id}/view`)).status).toBe(200);
    expect((await bob.agent.get(`/api/documents/${docTimed.id}/download`)).status).toBe(200);
    expect((await bob.agent.get(`/api/shares/token/${timedToken}/download`)).status).toBe(200);

    // Audit trail includes expiresAt metadata and access_denied entries, and hash chain stays intact
    const auditRes = await alice.agent.get(`/api/documents/${docTimed.id}/audit`);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.verification.valid).toBe(true);
    const shareEvents = auditRes.body.logs.filter(
      (l: { action: string }) => l.action === 'share' || l.action === 'share_updated'
    );
    expect(shareEvents.some((e: { metadata_json: string }) => e.metadata_json.includes(extendedIso))).toBe(true);
    const deniedCount = auditRes.body.logs.filter(
      (l: { action: string; actor_email: string }) =>
        l.action === 'access_denied' && l.actor_email === 'bob@company.com'
    ).length;
    expect(deniedCount).toBe(8);

    const verification = await verifyAuditChain(db);
    expect(verification.valid).toBe(true);
  });

  it('rejects unknown email login with generic 401 and enforces hybrid HS256 JWT session checks', async () => {
    const alice = await signupUser('alice@company.com', 'Alice');

    // Unknown email vs wrong password return identical generic 401 with no account created
    const unknownRes = await request(app)
      .post('/api/auth/login')
      .set(CSRF)
      .send({ email: 'jagadeesh@gmail.com', password: 'SomePassword123!' });
    const wrongPwRes = await request(app)
      .post('/api/auth/login')
      .set(CSRF)
      .send({ email: 'alice@company.com', password: 'WrongPassword123!' });

    expect(unknownRes.status).toBe(401);
    expect(wrongPwRes.status).toBe(401);
    expect(unknownRes.body).toEqual({ error: 'Invalid email or password' });
    expect(wrongPwRes.body).toEqual(unknownRes.body);
    expect(unknownRes.headers['set-cookie']).toBeUndefined();
    expect(
      await db.get('SELECT id FROM users WHERE email = ?', ['jagadeesh@gmail.com'])
    ).toBeUndefined();
    const unknownAudit = await db.all<{ action: string }>(
      'SELECT action FROM audit_logs WHERE actor_email = ?',
      ['jagadeesh@gmail.com']
    );
    expect(unknownAudit.map((a) => a.action)).toEqual(['login_failed']);
    expect((await verifyAuditChain(db)).valid).toBe(true);

    // Verify JWT shape in cookie (not in JSON body)
    const loginRes = await request(app)
      .post('/api/auth/login')
      .set(CSRF)
      .send({ email: 'alice@company.com', password: 'StrongPassword123!' });
    expect(loginRes.status).toBe(200);
    expect((loginRes.body as Record<string, unknown>).token).toBeUndefined();
    const rawCookie = (loginRes.headers['set-cookie'] as unknown as string[])[0]!;
    const jwtStr = rawCookie.split(';')[0]!.replace('tv_session=', '');
    const parts = jwtStr.split('.');
    expect(parts).toHaveLength(3);
    const header = JSON.parse(Buffer.from(parts[0]!, 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(parts[1]!, 'base64url').toString('utf8'));
    expect(header.alg).toBe('HS256');
    expect(payload.sub).toBe(alice.user.id);
    expect(typeof payload.jti).toBe('string');
    expect(payload.iss).toBe('trustvault');
    expect(payload.aud).toBe('trustvault');
    expect(payload.exp - payload.iat).toBe(8 * 3600);

    // Tampered token -> 401
    const tamperedJwt = `${parts[0]}.${parts[1]}.${parts[2]!.slice(0, -2)}aa`;
    expect(
      (await request(app).get('/api/auth/me').set('Cookie', `tv_session=${tamperedJwt}`)).status
    ).toBe(401);

    // alg: none unsigned token -> 401
    const noneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const noneJwt = `${noneHeader}.${parts[1]}.`;
    expect(
      (await request(app).get('/api/auth/me').set('Cookie', `tv_session=${noneJwt}`)).status
    ).toBe(401);

    // Expired JWT -> 401
    const expiredJwt = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(alice.user.id)
      .setJti(payload.jti as string)
      .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .setIssuer('trustvault')
      .setAudience('trustvault')
      .sign(new TextEncoder().encode(TEST_JWT_SECRET));
    expect(
      (await request(app).get('/api/auth/me').set('Cookie', `tv_session=${expiredJwt}`)).status
    ).toBe(401);

    // Wrong secret JWT -> 401
    const wrongSecretJwt = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(alice.user.id)
      .setJti(payload.jti as string)
      .setIssuedAt()
      .setExpirationTime('8h')
      .setIssuer('trustvault')
      .setAudience('trustvault')
      .sign(new TextEncoder().encode('completely-wrong-secret-key-32-chars-minimum!'));
    expect(
      (await request(app).get('/api/auth/me').set('Cookie', `tv_session=${wrongSecretJwt}`)).status
    ).toBe(401);

    // Logout deletes session row -> valid JWT dies immediately (401)
    expect(
      (await request(app).post('/api/auth/logout').set(CSRF).set('Cookie', `tv_session=${jwtStr}`))
        .status
    ).toBe(200);
    expect(
      (await request(app).get('/api/auth/me').set('Cookie', `tv_session=${jwtStr}`)).status
    ).toBe(401);
    expect(await db.get('SELECT id FROM sessions WHERE id = ?', [payload.jti])).toBeUndefined();
  });

  it('enforces email OTP verification, max attempts, expiry, reuse prevention, cooldown, and audit chain', async () => {
    const otpConfig = makeTestConfig({ emailVerification: true });
    const otpApp = createApp(db, otpConfig);

    // 1. Signup creates unverified user, emits 1 signup audit row, sends 6-digit OTP, sets no cookie
    const signupRes = await request(otpApp)
      .post('/api/auth/signup')
      .set(CSRF)
      .send({ email: 'jagadeesh@gmail.com', name: 'Jagadeesh', password: 'StrongPassword123!' });
    expect(signupRes.status).toBe(201);
    expect(signupRes.body.requiresVerification).toBe(true);
    expect(signupRes.headers['set-cookie']).toBeUndefined();

    const outbox1 = getTestMailOutbox().filter((m) => m.email === 'jagadeesh@gmail.com');
    expect(outbox1).toHaveLength(1);
    const firstCode = outbox1[0]!.code;
    expect(firstCode).toMatch(/^\d{6}$/);

    // 2. Unverified user cannot log in or reach documents (even if holding a signed JWT + session row)
    const unverifiedLogin = await request(otpApp)
      .post('/api/auth/login')
      .set(CSRF)
      .send({ email: 'jagadeesh@gmail.com', password: 'StrongPassword123!' });
    expect(unverifiedLogin.status).toBe(403);
    expect(unverifiedLogin.body.requiresVerification).toBe(true);
    expect(unverifiedLogin.headers['set-cookie']).toBeUndefined();
    expect((await request(otpApp).get('/api/documents/owned')).status).toBe(401);

    const unverifiedUserRow = await db.get<{ id: string }>(
      'SELECT id FROM users WHERE email = ?',
      ['jagadeesh@gmail.com']
    );
    const forcedSessionId = crypto.randomUUID();
    await db.run(
      `INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at, revoked_at)
       VALUES (?, ?, ?, ?, ?, NULL)`,
      [
        forcedSessionId,
        unverifiedUserRow!.id,
        crypto.randomUUID(),
        new Date().toISOString(),
        new Date(Date.now() + 3600_000).toISOString(),
      ]
    );
    const unverifiedJwt = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(unverifiedUserRow!.id)
      .setJti(forcedSessionId)
      .setIssuedAt()
      .setExpirationTime('8h')
      .setIssuer('trustvault')
      .setAudience('trustvault')
      .sign(new TextEncoder().encode(TEST_JWT_SECRET));
    expect(
      (
        await request(otpApp)
          .get('/api/documents/owned')
          .set('Cookie', `tv_session=${unverifiedJwt}`)
      ).status
    ).toBe(401);

    // 3. Unknown email on resend & verify-email gives generic responses
    const unknownResend = await request(otpApp)
      .post('/api/auth/resend-code')
      .set(CSRF)
      .send({ email: 'nobody-here@example.com' });
    expect(unknownResend.status).toBe(200);
    expect(unknownResend.body.message).toBe('If that email exists, a code was sent.');

    const unknownVerify = await request(otpApp)
      .post('/api/auth/verify-email')
      .set(CSRF)
      .send({ email: 'nobody-here@example.com', code: '123456' });
    expect(unknownVerify.status).toBe(401);
    expect(unknownVerify.body).toEqual({ error: 'Invalid or expired verification code' });

    // 4. Resend cooldown blocks immediate resend (< 60s)
    const cooldownRes = await request(otpApp)
      .post('/api/auth/resend-code')
      .set(CSRF)
      .send({ email: 'jagadeesh@gmail.com' });
    expect(cooldownRes.status).toBe(429);

    // 5. After cooldown, resend issues a new code and invalidates the old code
    await db.run('UPDATE email_otps SET last_sent_at = ?', ['2000-01-01T00:00:00.000Z']);
    const resendOk = await request(otpApp)
      .post('/api/auth/resend-code')
      .set(CSRF)
      .send({ email: 'jagadeesh@gmail.com' });
    expect(resendOk.status).toBe(200);
    expect(resendOk.body.message).toBe('If that email exists, a code was sent.');

    const outbox2 = getTestMailOutbox().filter((m) => m.email === 'jagadeesh@gmail.com');
    expect(outbox2).toHaveLength(2);
    const secondCode = outbox2[1]!.code;

    // Old code fails if different -> returns same generic error as unknown email
    let expectedFailedCount = 0;
    if (secondCode !== firstCode) {
      const oldCodeRes = await request(otpApp)
        .post('/api/auth/verify-email')
        .set(CSRF)
        .send({ email: 'jagadeesh@gmail.com', code: firstCode });
      expect(oldCodeRes.status).toBe(401);
      expect(oldCodeRes.body).toEqual(unknownVerify.body);
      expectedFailedCount += 1;
    }

    // 6. Expired code fails
    await db.run('UPDATE email_otps SET expires_at = ?, attempts = 0', ['2000-01-01T00:00:00.000Z']);
    const expiredCodeRes = await request(otpApp)
      .post('/api/auth/verify-email')
      .set(CSRF)
      .send({ email: 'jagadeesh@gmail.com', code: secondCode });
    expect(expiredCodeRes.status).toBe(401);
    expectedFailedCount += 1;

    // Restore future expiry and test max 5 wrong attempts -> 6th attempt blocked even with valid code
    await db.run('UPDATE email_otps SET expires_at = ?, attempts = 0', [
      new Date(Date.now() + 600_000).toISOString(),
    ]);
    const wrongCode = secondCode === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      const badRes = await request(otpApp)
        .post('/api/auth/verify-email')
        .set(CSRF)
        .send({ email: 'jagadeesh@gmail.com', code: wrongCode });
      expect(badRes.status).toBe(401);
      expect(badRes.body).toEqual(unknownVerify.body);
      expectedFailedCount += 1;
    }
    const sixthAttempt = await request(otpApp)
      .post('/api/auth/verify-email')
      .set(CSRF)
      .send({ email: 'jagadeesh@gmail.com', code: secondCode });
    expect(sixthAttempt.status).toBe(429);
    expectedFailedCount += 1;

    // 7. Request fresh code after cooldown, verify -> logs in with JWT cookie
    await db.run('UPDATE email_otps SET last_sent_at = ?', ['2000-01-01T00:00:00.000Z']);
    expect(
      (
        await request(otpApp)
          .post('/api/auth/resend-code')
          .set(CSRF)
          .send({ email: 'jagadeesh@gmail.com' })
      ).status
    ).toBe(200);
    const outbox3 = getTestMailOutbox().filter((m) => m.email === 'jagadeesh@gmail.com');
    const thirdCode = outbox3[2]!.code;

    const verifyRes = await request(otpApp)
      .post('/api/auth/verify-email')
      .set(CSRF)
      .send({ email: 'jagadeesh@gmail.com', code: thirdCode });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.user.email).toBe('jagadeesh@gmail.com');
    const verifiedCookie = (verifyRes.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
    expect((await request(otpApp).get('/api/documents/owned').set('Cookie', verifiedCookie)).status).toBe(
      200
    );

    // 8. Code cannot be reused
    const reuseRes = await request(otpApp)
      .post('/api/auth/verify-email')
      .set(CSRF)
      .send({ email: 'jagadeesh@gmail.com', code: thirdCode });
    expect(reuseRes.status).toBe(400);

    // 9. Audit chain remains valid with exact-once logging per step
    const logs = await db.all<{ action: string }>('SELECT action FROM audit_logs WHERE actor_email = ?', [
      'jagadeesh@gmail.com',
    ]);
    expect(logs.filter((l) => l.action === 'signup')).toHaveLength(1);
    expect(logs.filter((l) => l.action === 'login')).toHaveLength(1);
    expect(logs.filter((l) => l.action === 'login_failed')).toHaveLength(expectedFailedCount);
    expect((await verifyAuditChain(db)).valid).toBe(true);
  });
});
