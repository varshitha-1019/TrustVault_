import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type {
  DbAdapter,
  DocumentWithOwnerRow,
  ShareRow,
  ShareWithUserRow,
  UserRow,
} from '../db/types.js';
import { getRequestContext, requireAuth } from '../security/auth.js';
import { authorizeDocumentAccess } from '../security/authz.js';
import { generateOpaqueToken } from '../security/crypto.js';
import { appendAuditEvent, recordAuditEvent } from '../services/audit.js';
import { sendDocumentContent } from './documents.js';

const grantShareSchema = z.object({
  email: z.string().trim().email().max(254),
  permission: z.enum(['view', 'download']),
});

export function createDocumentSharesRouter(db: DbAdapter): Router {
  const router = Router({ mergeParams: true });
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const user = req.user!;
      const docId = (req.params as { id: string }).id;
      const authz = await authorizeDocumentAccess(db, user, docId, 'manage');

      if (!authz.allowed) {
        if (authz.reason === 'not_found') {
          res.status(404).json({ error: 'Document not found' });
          return;
        }
        await recordAuditEvent(db, {
          actorUserId: user.id,
          actorEmail: user.email,
          action: 'access_denied',
          documentId: authz.document?.id ?? docId,
          documentTitle: authz.document?.title ?? null,
          metadata: { ...getRequestContext(req), endpoint: 'list_shares' },
        });
        res.status(403).json({ error: 'Only the document owner or an admin can view shares' });
        return;
      }

      const shares = await db.all<ShareWithUserRow>(
        `SELECT s.*, u.email AS grantee_email, u.name AS grantee_name
         FROM document_shares s
         JOIN users u ON u.id = s.grantee_user_id
         WHERE s.document_id = ? AND s.revoked_at IS NULL
         ORDER BY s.updated_at DESC`,
        [docId]
      );

      res.json({ shares });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const user = req.user!;
      const docId = (req.params as { id: string }).id;
      const authz = await authorizeDocumentAccess(db, user, docId, 'manage');

      if (!authz.allowed) {
        if (authz.reason === 'not_found') {
          res.status(404).json({ error: 'Document not found' });
          return;
        }
        await recordAuditEvent(db, {
          actorUserId: user.id,
          actorEmail: user.email,
          action: 'access_denied',
          documentId: authz.document?.id ?? docId,
          documentTitle: authz.document?.title ?? null,
          metadata: { ...getRequestContext(req), endpoint: 'grant_share' },
        });
        res.status(403).json({ error: 'Only the document owner or an admin can share this document' });
        return;
      }

      const parsed = grantShareSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Valid colleague email and permission ("view" or "download") are required',
        });
        return;
      }

      const targetEmail = parsed.data.email.toLowerCase();
      const permission = parsed.data.permission;

      const grantee = await db.get<UserRow>('SELECT * FROM users WHERE email = ?', [targetEmail]);
      if (!grantee) {
        res.status(404).json({ error: `No account found for ${targetEmail}` });
        return;
      }

      if (grantee.id === authz.document.owner_id) {
        res.status(400).json({ error: 'The document owner already has full access' });
        return;
      }

      const nowIso = new Date().toISOString();

      const result = await db.transaction(async (tx) => {
        const existing = await tx.get<ShareRow>(
          `SELECT * FROM document_shares
           WHERE document_id = ? AND grantee_user_id = ? AND revoked_at IS NULL`,
          [docId, grantee.id]
        );

        if (existing) {
          await tx.run(
            'UPDATE document_shares SET permission = ?, updated_at = ? WHERE id = ?',
            [permission, nowIso, existing.id]
          );

          await appendAuditEvent(tx, {
            actorUserId: user.id,
            actorEmail: user.email,
            action: 'share_updated',
            documentId: authz.document.id,
            documentTitle: authz.document.title,
            targetUserId: grantee.id,
            targetEmail: grantee.email,
            permission,
            metadata: {
              ...getRequestContext(req),
              previousPermission: existing.permission,
              shareId: existing.id,
            },
          });

          const updated = await tx.get<ShareWithUserRow>(
            `SELECT s.*, u.email AS grantee_email, u.name AS grantee_name
             FROM document_shares s JOIN users u ON u.id = s.grantee_user_id
             WHERE s.id = ?`,
            [existing.id]
          );
          return { share: updated!, isNew: false };
        }

        const shareId = crypto.randomUUID();
        const shareToken = generateOpaqueToken(24);

        await tx.run(
          `INSERT INTO document_shares (
            id, document_id, grantee_user_id, permission, share_token,
            granted_by, created_at, updated_at, revoked_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
          [shareId, docId, grantee.id, permission, shareToken, user.id, nowIso, nowIso]
        );

        await appendAuditEvent(tx, {
          actorUserId: user.id,
          actorEmail: user.email,
          action: 'share',
          documentId: authz.document.id,
          documentTitle: authz.document.title,
          targetUserId: grantee.id,
          targetEmail: grantee.email,
          permission,
          metadata: {
            ...getRequestContext(req),
            shareId,
          },
        });

        const created = await tx.get<ShareWithUserRow>(
          `SELECT s.*, u.email AS grantee_email, u.name AS grantee_name
           FROM document_shares s JOIN users u ON u.id = s.grantee_user_id
           WHERE s.id = ?`,
          [shareId]
        );
        return { share: created!, isNew: true };
      });

      res.status(result.isNew ? 201 : 200).json({ share: result.share });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:targetUserId', async (req, res, next) => {
    try {
      const user = req.user!;
      const { id: docId, targetUserId } = req.params as unknown as {
        id: string;
        targetUserId: string;
      };
      const authz = await authorizeDocumentAccess(db, user, docId, 'manage');

      if (!authz.allowed) {
        if (authz.reason === 'not_found') {
          res.status(404).json({ error: 'Document not found' });
          return;
        }
        await recordAuditEvent(db, {
          actorUserId: user.id,
          actorEmail: user.email,
          action: 'access_denied',
          documentId: authz.document?.id ?? docId,
          documentTitle: authz.document?.title ?? null,
          metadata: { ...getRequestContext(req), endpoint: 'revoke_share', targetUserId },
        });
        res.status(403).json({ error: 'Only the document owner or an admin can revoke access' });
        return;
      }

      const nowIso = new Date().toISOString();
      const revoked = await db.transaction(async (tx) => {
        const share = await tx.get<ShareWithUserRow>(
          `SELECT s.*, u.email AS grantee_email, u.name AS grantee_name
           FROM document_shares s
           JOIN users u ON u.id = s.grantee_user_id
           WHERE s.document_id = ? AND s.grantee_user_id = ? AND s.revoked_at IS NULL`,
          [docId, targetUserId]
        );

        if (!share) {
          return null;
        }

        await tx.run(
          'UPDATE document_shares SET revoked_at = ?, updated_at = ? WHERE id = ?',
          [nowIso, nowIso, share.id]
        );

        await appendAuditEvent(tx, {
          actorUserId: user.id,
          actorEmail: user.email,
          action: 'revoke',
          documentId: authz.document.id,
          documentTitle: authz.document.title,
          targetUserId: share.grantee_user_id,
          targetEmail: share.grantee_email,
          permission: share.permission,
          metadata: {
            ...getRequestContext(req),
            shareId: share.id,
          },
        });

        return share;
      });

      if (!revoked) {
        res.status(404).json({ error: 'Active share not found for this user' });
        return;
      }

      res.json({ ok: true, revokedAt: nowIso });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

/**
 * Authenticated share-token endpoints.
 * Proves G2: revoking a share immediately invalidates its share token too.
 * Proves G1: a stolen/guessed share token cannot be used by a different user.
 */
export function createShareTokenRouter(db: DbAdapter): Router {
  const router = Router();
  router.use(requireAuth);

  async function resolveTokenAccess(
    token: string,
    userId: string,
    requiredCapability: 'view' | 'download'
  ) {
    const row = await db.get<
      ShareRow & {
        doc_id: string;
        doc_owner_id: string;
        doc_title: string;
        doc_original_filename: string;
        doc_mime_type: string;
        doc_size_bytes: number;
        doc_sha256: string;
        doc_created_at: string;
        doc_deleted_at: string | null;
        owner_email: string;
        owner_name: string;
      }
    >(
      `SELECT
         s.*,
         d.id AS doc_id,
         d.owner_id AS doc_owner_id,
         d.title AS doc_title,
         d.original_filename AS doc_original_filename,
         d.mime_type AS doc_mime_type,
         d.size_bytes AS doc_size_bytes,
         d.sha256 AS doc_sha256,
         d.created_at AS doc_created_at,
         d.deleted_at AS doc_deleted_at,
         u.email AS owner_email,
         u.name AS owner_name
       FROM document_shares s
       JOIN documents d ON d.id = s.document_id
       JOIN users u ON u.id = d.owner_id
       WHERE s.share_token = ?`,
      [token]
    );

    if (!row || row.doc_deleted_at !== null) {
      return { allowed: false as const, status: 404 as const };
    }

    const doc: DocumentWithOwnerRow = {
      id: row.doc_id,
      owner_id: row.doc_owner_id,
      title: row.doc_title,
      original_filename: row.doc_original_filename,
      mime_type: row.doc_mime_type,
      size_bytes: Number(row.doc_size_bytes),
      sha256: row.doc_sha256,
      created_at: row.doc_created_at,
      deleted_at: row.doc_deleted_at,
      owner_email: row.owner_email,
      owner_name: row.owner_name,
    };

    if (row.revoked_at !== null) {
      return { allowed: false as const, status: 403 as const, document: doc };
    }

    const isOwner = row.doc_owner_id === userId;
    const isGrantee = row.grantee_user_id === userId;
    if (!isOwner && !isGrantee) {
      return { allowed: false as const, status: 403 as const, document: doc };
    }

    if (requiredCapability === 'download' && !isOwner && row.permission !== 'download') {
      return { allowed: false as const, status: 403 as const, document: doc };
    }

    return {
      allowed: true as const,
      document: doc,
      accessLevel: isOwner ? ('owner' as const) : row.permission,
      shareId: row.id,
    };
  }

  router.get('/:token', async (req, res, next) => {
    try {
      const user = req.user!;
      const result = await resolveTokenAccess(req.params.token!, user.id, 'view');
      if (!result.allowed) {
        if (result.status === 403 && result.document) {
          await recordAuditEvent(db, {
            actorUserId: user.id,
            actorEmail: user.email,
            action: 'access_denied',
            documentId: result.document.id,
            documentTitle: result.document.title,
            metadata: { ...getRequestContext(req), endpoint: 'share_token_metadata' },
          });
        }
        res.status(result.status).json({
          error: result.status === 404 ? 'Share link not found' : 'Access denied or revoked',
        });
        return;
      }

      res.json({
        document: result.document,
        accessLevel: result.accessLevel,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:token/view', async (req, res, next) => {
    try {
      const user = req.user!;
      const result = await resolveTokenAccess(req.params.token!, user.id, 'view');
      if (!result.allowed) {
        if (result.status === 403 && result.document) {
          await recordAuditEvent(db, {
            actorUserId: user.id,
            actorEmail: user.email,
            action: 'access_denied',
            documentId: result.document.id,
            documentTitle: result.document.title,
            metadata: { ...getRequestContext(req), endpoint: 'share_token_view' },
          });
        }
        res.status(result.status).json({
          error: result.status === 404 ? 'Share link not found' : 'Access denied or revoked',
        });
        return;
      }

      const blob = await db.get<{ data: Uint8Array | Buffer }>(
        'SELECT data FROM document_blobs WHERE document_id = ?',
        [result.document.id]
      );
      if (!blob) {
        res.status(404).json({ error: 'Document content not found' });
        return;
      }

      await recordAuditEvent(db, {
        actorUserId: user.id,
        actorEmail: user.email,
        action: 'view',
        documentId: result.document.id,
        documentTitle: result.document.title,
        permission: result.accessLevel,
        metadata: { ...getRequestContext(req), via: 'share_token' },
      });

      sendDocumentContent(res, {
        data: Buffer.from(blob.data),
        filename: result.document.original_filename,
        mimeType: result.document.mime_type,
        disposition: 'inline',
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:token/download', async (req, res, next) => {
    try {
      const user = req.user!;
      const result = await resolveTokenAccess(req.params.token!, user.id, 'download');
      if (!result.allowed) {
        if (result.status === 403 && result.document) {
          await recordAuditEvent(db, {
            actorUserId: user.id,
            actorEmail: user.email,
            action: 'access_denied',
            documentId: result.document.id,
            documentTitle: result.document.title,
            metadata: { ...getRequestContext(req), endpoint: 'share_token_download' },
          });
        }
        res.status(result.status).json({
          error: result.status === 404 ? 'Share link not found' : 'Download denied or access revoked',
        });
        return;
      }

      const blob = await db.get<{ data: Uint8Array | Buffer }>(
        'SELECT data FROM document_blobs WHERE document_id = ?',
        [result.document.id]
      );
      if (!blob) {
        res.status(404).json({ error: 'Document content not found' });
        return;
      }

      await recordAuditEvent(db, {
        actorUserId: user.id,
        actorEmail: user.email,
        action: 'download',
        documentId: result.document.id,
        documentTitle: result.document.title,
        permission: result.accessLevel,
        metadata: { ...getRequestContext(req), via: 'share_token' },
      });

      sendDocumentContent(res, {
        data: Buffer.from(blob.data),
        filename: result.document.original_filename,
        mimeType: result.document.mime_type,
        disposition: 'attachment',
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
