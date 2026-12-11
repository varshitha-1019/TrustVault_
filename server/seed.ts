import crypto from 'node:crypto';
import { loadConfig } from './config.js';
import { createDatabase } from './db/index.js';
import type { DbAdapter, UserRole } from './db/types.js';
import { generateOpaqueToken, hashPassword, sha256Hex } from './security/crypto.js';
import { appendAuditEvent } from './services/audit.js';

async function ensureUser(
  db: DbAdapter,
  email: string,
  name: string,
  password: string,
  role: UserRole
): Promise<string> {
  const existing = await db.get<{ id: string }>('SELECT id FROM users WHERE email = ?', [email]);
  if (existing) return existing.id;

  const userId = crypto.randomUUID();
  const passwordHash = await hashPassword(password);
  const nowIso = new Date().toISOString();

  await db.transaction(async (tx) => {
    const verifiedVal = db.dialect === 'postgres' ? true : 1;
    await tx.run(
      `INSERT INTO users (id, email, name, password_hash, role, email_verified, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [userId, email, name, passwordHash, role, verifiedVal, nowIso]
    );
    await appendAuditEvent(tx, {
      actorUserId: userId,
      actorEmail: email,
      action: 'signup',
      metadata: { seededDemo: true, role },
    });
  });

  return userId;
}

async function ensureSampleDocument(
  db: DbAdapter,
  ownerId: string,
  ownerEmail: string,
  title: string,
  filename: string,
  content: string,
  mimeType: string
): Promise<string> {
  const existing = await db.get<{ id: string }>(
    'SELECT id FROM documents WHERE owner_id = ? AND title = ? AND deleted_at IS NULL',
    [ownerId, title]
  );
  if (existing) return existing.id;

  const docId = crypto.randomUUID();
  const buf = Buffer.from(content, 'utf8');
  const digest = sha256Hex(buf);
  const nowIso = new Date().toISOString();

  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO documents (
        id, owner_id, title, original_filename, mime_type, size_bytes, sha256, created_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      [docId, ownerId, title, filename, mimeType, buf.length, digest, nowIso]
    );
    await tx.run('INSERT INTO document_blobs (document_id, data) VALUES (?, ?)', [docId, buf]);
    await appendAuditEvent(tx, {
      actorUserId: ownerId,
      actorEmail: ownerEmail,
      action: 'upload',
      documentId: docId,
      documentTitle: title,
      metadata: { seededDemo: true, originalFilename: filename, mimeType, sizeBytes: buf.length },
    });
  });

  return docId;
}

async function main() {
  const config = loadConfig();
  const db = await createDatabase(config);

  const adminPassword = process.env.ADMIN_PASSWORD || 'AdminVault!2026';
  const demoPassword = process.env.DEMO_PASSWORD || 'TrustVault!2026';

  await ensureUser(
    db,
    process.env.ADMIN_EMAIL?.trim().toLowerCase() || 'admin@trustvault.local',
    'Security Admin',
    adminPassword,
    'admin'
  );
  const aliceId = await ensureUser(db, 'alice@trustvault.local', 'Alice Chen', demoPassword, 'user');
  const bobId = await ensureUser(db, 'bob@trustvault.local', 'Bob Martinez', demoPassword, 'user');
  await ensureUser(db, 'carol@trustvault.local', 'Carol Nguyen', demoPassword, 'user');

  const boardMemoId = await ensureSampleDocument(
    db,
    aliceId,
    'alice@trustvault.local',
    'Q4 Board Confidentiality Memo',
    'q4-board-memo.txt',
    'CONFIDENTIAL — Q4 Strategic Acquisition Summary\n\n1. Target valuation range: $42M - $48M.\n2. Closing target: Q1.\n3. Distribution restricted to executive committee.',
    'text/plain'
  );

  await ensureSampleDocument(
    db,
    aliceId,
    'alice@trustvault.local',
    'Zero-Trust Architecture Brief',
    'architecture-brief.md',
    '# Zero-Trust Architecture\n\n- Private by default\n- Server-side capability checks on every byte stream\n- SHA-256 hash-chained audit ledger',
    'text/markdown'
  );

  // Share board memo with Bob as VIEW-only if not already shared
  const existingShare = await db.get<{ id: string }>(
    'SELECT id FROM document_shares WHERE document_id = ? AND grantee_user_id = ? AND revoked_at IS NULL',
    [boardMemoId, bobId]
  );

  if (!existingShare) {
    const shareId = crypto.randomUUID();
    const shareToken = generateOpaqueToken(24);
    const nowIso = new Date().toISOString();
    await db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO document_shares (
          id, document_id, grantee_user_id, permission, share_token,
          granted_by, created_at, updated_at, revoked_at
        ) VALUES (?, ?, ?, 'view', ?, ?, ?, ?, NULL)`,
        [shareId, boardMemoId, bobId, shareToken, aliceId, nowIso, nowIso]
      );
      await appendAuditEvent(tx, {
        actorUserId: aliceId,
        actorEmail: 'alice@trustvault.local',
        action: 'share',
        documentId: boardMemoId,
        documentTitle: 'Q4 Board Confidentiality Memo',
        targetUserId: bobId,
        targetEmail: 'bob@trustvault.local',
        permission: 'view',
        metadata: { seededDemo: true, shareId },
      });
    });
  }

  await db.close();
  console.log('TrustVault demo seed complete (admin, alice, bob, carol + sample documents).');
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
