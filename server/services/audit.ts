import crypto from 'node:crypto';
import type { AuditEventInput, AuditLogRow, DbAdapter, DbQueryExecutor } from '../db/types.js';
import { computeAuditEntryHash, GENESIS_AUDIT_HASH } from '../security/crypto.js';

export async function appendAuditEvent(
  tx: DbQueryExecutor,
  event: AuditEventInput
): Promise<AuditLogRow> {
  const last = await tx.get<{ entry_hash: string }>(
    'SELECT entry_hash FROM audit_logs ORDER BY seq DESC LIMIT 1'
  );
  const prevHash = last?.entry_hash ?? GENESIS_AUDIT_HASH;
  const id = crypto.randomUUID();
  const occurredAt = new Date().toISOString();
  const metadataJson = JSON.stringify(event.metadata ?? {});

  const entryHash = computeAuditEntryHash({
    id,
    occurred_at: occurredAt,
    actor_user_id: event.actorUserId,
    actor_email: event.actorEmail,
    action: event.action,
    document_id: event.documentId ?? null,
    document_title: event.documentTitle ?? null,
    target_user_id: event.targetUserId ?? null,
    target_email: event.targetEmail ?? null,
    permission: event.permission ?? null,
    metadata_json: metadataJson,
    prev_hash: prevHash,
  });

  await tx.run(
    `INSERT INTO audit_logs (
      id, occurred_at, actor_user_id, actor_email, action,
      document_id, document_title, target_user_id, target_email,
      permission, metadata_json, prev_hash, entry_hash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      occurredAt,
      event.actorUserId,
      event.actorEmail,
      event.action,
      event.documentId ?? null,
      event.documentTitle ?? null,
      event.targetUserId ?? null,
      event.targetEmail ?? null,
      event.permission ?? null,
      metadataJson,
      prevHash,
      entryHash,
    ]
  );

  const inserted = await tx.get<AuditLogRow>('SELECT * FROM audit_logs WHERE id = ?', [id]);
  if (!inserted) {
    throw new Error('Failed to retrieve inserted audit log entry');
  }
  return inserted;
}

export async function recordAuditEvent(
  db: DbAdapter,
  event: AuditEventInput
): Promise<AuditLogRow> {
  return db.transaction((tx) => appendAuditEvent(tx, event));
}

export interface AuditChainVerification {
  valid: boolean;
  checkedCount: number;
  brokenAtSeq: number | null;
  reason: string | null;
}

export async function verifyAuditChain(db: DbAdapter): Promise<AuditChainVerification> {
  const rows = await db.all<AuditLogRow>('SELECT * FROM audit_logs ORDER BY seq ASC');
  let expectedPrevHash = GENESIS_AUDIT_HASH;
  let expectedSeq = 1;

  for (const row of rows) {
    if (Number(row.seq) !== expectedSeq) {
      return {
        valid: false,
        checkedCount: rows.length,
        brokenAtSeq: Number(row.seq),
        reason: `Sequence gap or out-of-order entry: expected seq ${expectedSeq}, got ${row.seq}`,
      };
    }
    if (row.prev_hash !== expectedPrevHash) {
      return {
        valid: false,
        checkedCount: rows.length,
        brokenAtSeq: Number(row.seq),
        reason: `prev_hash mismatch at seq ${row.seq}`,
      };
    }

    const recomputed = computeAuditEntryHash({
      id: row.id,
      occurred_at: row.occurred_at,
      actor_user_id: row.actor_user_id,
      actor_email: row.actor_email,
      action: row.action,
      document_id: row.document_id,
      document_title: row.document_title,
      target_user_id: row.target_user_id,
      target_email: row.target_email,
      permission: row.permission,
      metadata_json: row.metadata_json,
      prev_hash: row.prev_hash,
    });

    if (recomputed !== row.entry_hash) {
      return {
        valid: false,
        checkedCount: rows.length,
        brokenAtSeq: Number(row.seq),
        reason: `entry_hash tampered at seq ${row.seq}`,
      };
    }

    expectedPrevHash = row.entry_hash;
    expectedSeq += 1;
  }

  return {
    valid: true,
    checkedCount: rows.length,
    brokenAtSeq: null,
    reason: null,
  };
}
