import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type {
  DbAdapter,
  ShareRow,
  ShareWithUserRow,
  UserRow,
} from '../db/types.js';
import { getRequestContext, requireAuth } from '../security/auth.js';
import { authorizeDocumentAccess, authorizeShareTokenAccess } from '../security/authz.js';
import { generateOpaqueToken } from '../security/crypto.js';
import { appendAuditEvent, recordAuditEvent } from '../services/audit.js';
import { sendDocumentContent } from './documents.js';

const grantShareSchema = z
  .object({
    email: z.string().trim().email().max(254),
    permission: z.enum(['view', 'download']),
    expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .strict();

export function createDocumentSharesRouter(db: DbAdapter): Router {
  const router = Router({ mergeParams: true });
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const user = req.user!;
      const docId = (req.params as { id: string }).id;
      const authz = await authorizeDocumentAccess(db, user, docId, 'manage');

      if (!authz.allowed) {
        if (authz.document) {
          await recordAuditEvent(db, {
            actorUserId: user.id,
            actorEmail: user.email,
            action: 'access_denied',
            documentId: authz.document.id,
            documentTitle: authz.document.title,
            metadata: { ...getRequestContext(req), endpoint: 'list_shares' },
          });
        }
        res.status(404).json({ error: 'Document not found' });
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
        if (authz.document) {
          await recordAuditEvent(db, {
            actorUserId: user.id,
            actorEmail: user.email,
            action: 'access_denied',
            documentId: authz.document.id,
            documentTitle: authz.document.title,
            metadata: { ...getRequestContext(req), endpoint: 'grant_share' },
          });
        }
        res.status(404).json({ error: 'Document not found' });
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
      const hasExpiresAt = parsed.data.expiresAt !== undefined;
      const normalizedExpiresAt = parsed.data.expiresAt
        ? new Date(parsed.data.expiresAt).toISOString()
        : null;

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
          const nextExpiresAt = hasExpiresAt ? normalizedExpiresAt : existing.expires_at;
          await tx.run(
            'UPDATE document_shares SET permission = ?, expires_at = ?, updated_at = ? WHERE id = ?',
            [permission, nextExpiresAt, nowIso, existing.id]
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
              previousExpiresAt: existing.expires_at,
              expiresAt: nextExpiresAt,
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
        const nextExpiresAt = hasExpiresAt ? normalizedExpiresAt : null;

        await tx.run(
          `INSERT INTO document_shares (
            id, document_id, grantee_user_id, permission, share_token,
            granted_by, created_at, updated_at, expires_at, revoked_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
          [
            shareId,
            docId,
            grantee.id,
            permission,
            shareToken,
            user.id,
            nowIso,
            nowIso,
            nextExpiresAt,
          ]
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
            expiresAt: nextExpiresAt,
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
        if (authz.document) {
          await recordAuditEvent(db, {
            actorUserId: user.id,
            actorEmail: user.email,
            action: 'access_denied',
            documentId: authz.document.id,
            documentTitle: authz.document.title,
            metadata: { ...getRequestContext(req), endpoint: 'revoke_share', targetUserId },
          });
        }
        res.status(404).json({ error: 'Document not found' });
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
        res.status(404).json({ error: 'Document not found' });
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
 * Authenticated share-token endpoints delegating to authorizeShareTokenAccess.
 */
export function createShareTokenRouter(db: DbAdapter): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/:token', async (req, res, next) => {
    try {
      const user = req.user!;
      const result = await authorizeShareTokenAccess(db, user, req.params.token!, 'view');
      if (!result.allowed) {
        if (result.document) {
          await recordAuditEvent(db, {
            actorUserId: user.id,
            actorEmail: user.email,
            action: 'access_denied',
            documentId: result.document.id,
            documentTitle: result.document.title,
            metadata: { ...getRequestContext(req), endpoint: 'share_token_metadata' },
          });
        }
        res.status(404).json({ error: 'Document not found' });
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
      const result = await authorizeShareTokenAccess(db, user, req.params.token!, 'view');
      if (!result.allowed) {
        if (result.document) {
          await recordAuditEvent(db, {
            actorUserId: user.id,
            actorEmail: user.email,
            action: 'access_denied',
            documentId: result.document.id,
            documentTitle: result.document.title,
            metadata: { ...getRequestContext(req), endpoint: 'share_token_view' },
          });
        }
        res.status(404).json({ error: 'Document not found' });
        return;
      }

      const blob = await db.get<{ data: Uint8Array | Buffer }>(
        'SELECT data FROM document_blobs WHERE document_id = ?',
        [result.document.id]
      );
      if (!blob) {
        res.status(404).json({ error: 'Document not found' });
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
      const result = await authorizeShareTokenAccess(db, user, req.params.token!, 'download');
      if (!result.allowed) {
        if (result.document) {
          await recordAuditEvent(db, {
            actorUserId: user.id,
            actorEmail: user.email,
            action: 'access_denied',
            documentId: result.document.id,
            documentTitle: result.document.title,
            metadata: { ...getRequestContext(req), endpoint: 'share_token_download' },
          });
        }
        if (result.status === 403) {
          res.status(403).json({ error: 'Download permission denied' });
          return;
        }
        res.status(404).json({ error: 'Document not found' });
        return;
      }

      const blob = await db.get<{ data: Uint8Array | Buffer }>(
        'SELECT data FROM document_blobs WHERE document_id = ?',
        [result.document.id]
      );
      if (!blob) {
        res.status(404).json({ error: 'Document not found' });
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
