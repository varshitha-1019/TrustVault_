import crypto from 'node:crypto';
import path from 'node:path';
import { Router, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import type {
  AuditLogRow,
  DbAdapter,
  OwnedDocumentSummary,
  SharedDocumentSummary,
} from '../db/types.js';
import { getRequestContext, requireAuth } from '../security/auth.js';
import { authorizeDocumentAccess } from '../security/authz.js';
import { sha256Hex } from '../security/crypto.js';
import { sniffMimeType } from '../security/mime.js';
import { appendAuditEvent, recordAuditEvent, verifyAuditChain } from '../services/audit.js';

const ACTIVE_SCRIPT_MIME_TYPES = new Set([
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'text/javascript',
  'application/javascript',
  'application/x-javascript',
  'text/xml',
  'application/xml',
]);

const uploadBodySchema = z
  .object({
    title: z.string().trim().max(180).optional(),
  })
  .strict();

export function sanitizeFilename(rawName: string): string {
  const base = path.basename(rawName || 'document');
  const cleaned = base.replace(/[\r\n\0<>:"/\\|?*]/g, '_').trim();
  return cleaned.slice(0, 180) || 'document';
}

export function sendDocumentContent(
  res: Response,
  opts: {
    data: Buffer;
    filename: string;
    mimeType: string;
    disposition: 'inline' | 'attachment';
  }
): void {
  const safeName = sanitizeFilename(opts.filename);
  const asciiFallback = safeName.replace(/[^\x20-\x7E]/g, '_').replace(/"/g, '');
  const encodedName = encodeURIComponent(safeName);

  // Neutralize stored XSS if untrusted HTML/SVG/JS/XML is viewed inline
  const safeInlineType = ACTIVE_SCRIPT_MIME_TYPES.has(opts.mimeType.toLowerCase())
    ? 'text/plain; charset=utf-8'
    : opts.mimeType || 'application/octet-stream';

  const contentType =
    opts.disposition === 'inline'
      ? safeInlineType
      : opts.mimeType || 'application/octet-stream';

  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Length', String(opts.data.length));
  res.setHeader(
    'Content-Disposition',
    `${opts.disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encodedName}`
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");

  res.status(200).send(opts.data);
}

export function createDocumentsRouter(db: DbAdapter, config: AppConfig): Router {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: config.maxUploadBytes,
      files: 1,
    },
  });

  router.use(requireAuth);

  router.get('/owned', async (req, res, next) => {
    try {
      const user = req.user!;
      const nowIso = new Date().toISOString();
      const rows = await db.all<OwnedDocumentSummary>(
        `SELECT
           d.id,
           d.title,
           d.original_filename,
           d.mime_type,
           d.size_bytes,
           d.sha256,
           d.created_at,
           (
             SELECT COUNT(*)
             FROM document_shares s
             WHERE s.document_id = d.id
               AND s.revoked_at IS NULL
               AND (s.expires_at IS NULL OR s.expires_at > ?)
           ) AS active_shares_count
         FROM documents d
         WHERE d.owner_id = ? AND d.deleted_at IS NULL
         ORDER BY d.created_at DESC`,
        [nowIso, user.id]
      );

      res.json({
        documents: rows.map((r) => ({
          ...r,
          size_bytes: Number(r.size_bytes),
          active_shares_count: Number(r.active_shares_count),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/shared', async (req, res, next) => {
    try {
      const user = req.user!;
      const nowIso = new Date().toISOString();
      const rows = await db.all<SharedDocumentSummary>(
        `SELECT
           d.id AS document_id,
           d.title,
           d.original_filename,
           d.mime_type,
           d.size_bytes,
           d.sha256,
           d.created_at,
           d.owner_id,
           u.email AS owner_email,
           u.name AS owner_name,
           s.id AS share_id,
           s.permission,
           s.share_token,
           s.updated_at AS shared_at,
           s.expires_at
         FROM document_shares s
         JOIN documents d ON d.id = s.document_id
         JOIN users u ON u.id = d.owner_id
         WHERE s.grantee_user_id = ?
           AND s.revoked_at IS NULL
           AND (s.expires_at IS NULL OR s.expires_at > ?)
           AND d.deleted_at IS NULL
         ORDER BY s.updated_at DESC`,
        [user.id, nowIso]
      );

      res.json({
        documents: rows.map((r) => ({
          ...r,
          size_bytes: Number(r.size_bytes),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', upload.single('file'), async (req, res, next) => {
    try {
      const user = req.user!;
      const parsedBody = uploadBodySchema.safeParse(req.body ?? {});
      if (!parsedBody.success) {
        res.status(400).json({ error: 'Invalid upload metadata fields' });
        return;
      }

      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'A file upload ("file" field) is required' });
        return;
      }

      const originalFilename = sanitizeFilename(file.originalname);
      const title = (parsedBody.data.title || originalFilename).slice(0, 180);
      // Magic-byte sniffing overrides untrusted client MIME headers
      const mimeType = sniffMimeType(file.buffer, file.mimetype, originalFilename).slice(0, 120);
      const sizeBytes = file.buffer.length;
      const digest = sha256Hex(file.buffer);
      const docId = crypto.randomUUID();
      const nowIso = new Date().toISOString();

      await db.transaction(async (tx) => {
        await tx.run(
          `INSERT INTO documents (
            id, owner_id, title, original_filename, mime_type, size_bytes, sha256, created_at, deleted_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
          [docId, user.id, title, originalFilename, mimeType, sizeBytes, digest, nowIso]
        );

        await tx.run(
          'INSERT INTO document_blobs (document_id, data) VALUES (?, ?)',
          [docId, file.buffer]
        );

        await appendAuditEvent(tx, {
          actorUserId: user.id,
          actorEmail: user.email,
          action: 'upload',
          documentId: docId,
          documentTitle: title,
          metadata: {
            ...getRequestContext(req),
            originalFilename,
            mimeType,
            declaredMimeType: file.mimetype,
            sizeBytes,
            sha256: digest,
          },
        });
      });

      res.status(201).json({
        document: {
          id: docId,
          title,
          original_filename: originalFilename,
          mime_type: mimeType,
          size_bytes: sizeBytes,
          sha256: digest,
          created_at: nowIso,
          active_shares_count: 0,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const user = req.user!;
      const docId = req.params.id!;
      const authz = await authorizeDocumentAccess(db, user, docId, 'view');

      if (!authz.allowed) {
        if (authz.document) {
          await recordAuditEvent(db, {
            actorUserId: user.id,
            actorEmail: user.email,
            action: 'access_denied',
            documentId: authz.document.id,
            documentTitle: authz.document.title,
            metadata: { ...getRequestContext(req), endpoint: 'metadata' },
          });
        }
        res.status(404).json({ error: 'Document not found' });
        return;
      }

      const d = authz.document;
      res.json({
        document: {
          id: d.id,
          title: d.title,
          original_filename: d.original_filename,
          mime_type: d.mime_type,
          size_bytes: Number(d.size_bytes),
          sha256: d.sha256,
          created_at: d.created_at,
          owner_id: d.owner_id,
          owner_email: d.owner_email,
          owner_name: d.owner_name,
        },
        accessLevel: authz.accessLevel,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/view', async (req, res, next) => {
    try {
      const user = req.user!;
      const docId = req.params.id!;
      const authz = await authorizeDocumentAccess(db, user, docId, 'view');

      if (!authz.allowed) {
        if (authz.document) {
          await recordAuditEvent(db, {
            actorUserId: user.id,
            actorEmail: user.email,
            action: 'access_denied',
            documentId: authz.document.id,
            documentTitle: authz.document.title,
            metadata: { ...getRequestContext(req), endpoint: 'view' },
          });
        }
        res.status(404).json({ error: 'Document not found' });
        return;
      }

      const blob = await db.get<{ data: Uint8Array | Buffer }>(
        'SELECT data FROM document_blobs WHERE document_id = ?',
        [docId]
      );
      if (!blob) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }

      await recordAuditEvent(db, {
        actorUserId: user.id,
        actorEmail: user.email,
        action: 'view',
        documentId: authz.document.id,
        documentTitle: authz.document.title,
        permission: authz.accessLevel,
        metadata: getRequestContext(req),
      });

      sendDocumentContent(res, {
        data: Buffer.from(blob.data),
        filename: authz.document.original_filename,
        mimeType: authz.document.mime_type,
        disposition: 'inline',
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/download', async (req, res, next) => {
    try {
      const user = req.user!;
      const docId = req.params.id!;
      const authz = await authorizeDocumentAccess(db, user, docId, 'download');

      if (!authz.allowed) {
        if (authz.document) {
          await recordAuditEvent(db, {
            actorUserId: user.id,
            actorEmail: user.email,
            action: 'access_denied',
            documentId: authz.document.id,
            documentTitle: authz.document.title,
            metadata: {
              ...getRequestContext(req),
              endpoint: 'download',
              reason: authz.reason,
            },
          });
        }
        if (authz.status === 403) {
          res.status(403).json({ error: 'Download permission denied' });
          return;
        }
        res.status(404).json({ error: 'Document not found' });
        return;
      }

      const blob = await db.get<{ data: Uint8Array | Buffer }>(
        'SELECT data FROM document_blobs WHERE document_id = ?',
        [docId]
      );
      if (!blob) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }

      await recordAuditEvent(db, {
        actorUserId: user.id,
        actorEmail: user.email,
        action: 'download',
        documentId: authz.document.id,
        documentTitle: authz.document.title,
        permission: authz.accessLevel,
        metadata: getRequestContext(req),
      });

      sendDocumentContent(res, {
        data: Buffer.from(blob.data),
        filename: authz.document.original_filename,
        mimeType: authz.document.mime_type,
        disposition: 'attachment',
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/audit', async (req, res, next) => {
    try {
      const user = req.user!;
      const docId = req.params.id!;
      const authz = await authorizeDocumentAccess(db, user, docId, 'audit', {
        includeDeleted: true,
      });

      if (!authz.allowed) {
        if (authz.document) {
          await recordAuditEvent(db, {
            actorUserId: user.id,
            actorEmail: user.email,
            action: 'access_denied',
            documentId: authz.document.id,
            documentTitle: authz.document.title,
            metadata: { ...getRequestContext(req), endpoint: 'document_audit' },
          });
        }
        res.status(404).json({ error: 'Document not found' });
        return;
      }

      const logs = await db.all<AuditLogRow>(
        'SELECT * FROM audit_logs WHERE document_id = ? ORDER BY seq DESC',
        [docId]
      );
      const verification = await verifyAuditChain(db);

      res.json({
        document: {
          id: authz.document.id,
          title: authz.document.title,
          deleted_at: authz.document.deleted_at,
        },
        logs,
        verification,
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const user = req.user!;
      const docId = req.params.id!;
      const authz = await authorizeDocumentAccess(db, user, docId, 'manage');

      if (!authz.allowed) {
        if (authz.document) {
          await recordAuditEvent(db, {
            actorUserId: user.id,
            actorEmail: user.email,
            action: 'access_denied',
            documentId: authz.document.id,
            documentTitle: authz.document.title,
            metadata: { ...getRequestContext(req), endpoint: 'delete' },
          });
        }
        res.status(404).json({ error: 'Document not found' });
        return;
      }

      const nowIso = new Date().toISOString();
      await db.transaction(async (tx) => {
        await tx.run('UPDATE documents SET deleted_at = ? WHERE id = ?', [nowIso, docId]);
        await tx.run(
          'UPDATE document_shares SET revoked_at = ?, updated_at = ? WHERE document_id = ? AND revoked_at IS NULL',
          [nowIso, nowIso, docId]
        );
        await tx.run('DELETE FROM document_blobs WHERE document_id = ?', [docId]);

        await appendAuditEvent(tx, {
          actorUserId: user.id,
          actorEmail: user.email,
          action: 'delete',
          documentId: authz.document.id,
          documentTitle: authz.document.title,
          metadata: getRequestContext(req),
        });
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
