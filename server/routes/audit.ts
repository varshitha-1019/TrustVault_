import { Router } from 'express';
import type { AuditLogRow, DbAdapter, DocumentRow } from '../db/types.js';
import { getRequestContext, requireAuth } from '../security/auth.js';
import { recordAuditEvent, verifyAuditChain } from '../services/audit.js';

export function createAuditRouter(db: DbAdapter): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const user = req.user!;
      const actionFilter = typeof req.query.action === 'string' ? req.query.action.trim() : '';
      const docFilter = typeof req.query.documentId === 'string' ? req.query.documentId.trim() : '';

      const params: unknown[] = [];
      let sql: string;

      if (user.role === 'admin') {
        sql = 'SELECT * FROM audit_logs WHERE 1=1';
      } else {
        sql = `SELECT a.*
               FROM audit_logs a
               LEFT JOIN documents d ON d.id = a.document_id
               WHERE (d.owner_id = ? OR (a.document_id IS NULL AND a.actor_user_id = ?))`;
        params.push(user.id, user.id);
      }

      if (actionFilter) {
        sql += user.role === 'admin' ? ' AND action = ?' : ' AND a.action = ?';
        params.push(actionFilter);
      }
      if (docFilter) {
        sql += user.role === 'admin' ? ' AND document_id = ?' : ' AND a.document_id = ?';
        params.push(docFilter);
      }

      sql += user.role === 'admin' ? ' ORDER BY seq DESC LIMIT 500' : ' ORDER BY a.seq DESC LIMIT 500';

      const logs = await db.all<AuditLogRow>(sql, params);
      const verification = await verifyAuditChain(db);

      res.json({ logs, verification });
    } catch (err) {
      next(err);
    }
  });

  router.get('/verify', async (req, res, next) => {
    try {
      const verification = await verifyAuditChain(db);
      res.json({ verification });
    } catch (err) {
      next(err);
    }
  });

  router.get('/document/:id', async (req, res, next) => {
    try {
      const user = req.user!;
      const docId = req.params.id!;

      const doc = await db.get<DocumentRow>('SELECT * FROM documents WHERE id = ?', [docId]);
      if (!doc) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }

      if (doc.owner_id !== user.id && user.role !== 'admin') {
        await recordAuditEvent(db, {
          actorUserId: user.id,
          actorEmail: user.email,
          action: 'access_denied',
          documentId: doc.id,
          documentTitle: doc.title,
          metadata: { ...getRequestContext(req), endpoint: 'document_audit' },
        });
        res.status(403).json({ error: 'Only the document owner or an admin can inspect its audit trail' });
        return;
      }

      const logs = await db.all<AuditLogRow>(
        'SELECT * FROM audit_logs WHERE document_id = ? ORDER BY seq DESC',
        [docId]
      );
      const verification = await verifyAuditChain(db);

      res.json({
        document: {
          id: doc.id,
          title: doc.title,
          deleted_at: doc.deleted_at,
        },
        logs,
        verification,
      });
    } catch (err) {
      next(err);
    }
  });

  // Explicit 405 rejections for any mutation attempts on the audit trail
  router.all('*', (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.status(405).json({ error: 'Audit trail is append-only and cannot be modified or deleted' });
      return;
    }
    next();
  });

  return router;
}
