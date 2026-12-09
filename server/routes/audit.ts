import { Router, type Request } from 'express';
import type { AuditLogRow, DbAdapter } from '../db/types.js';
import { getRequestContext, requireAdmin, requireAuth } from '../security/auth.js';
import { authorizeDocumentAccess } from '../security/authz.js';
import { recordAuditEvent, verifyAuditChain } from '../services/audit.js';

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Prevent CSV formula injection in spreadsheet tools
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function logsToCsv(logs: AuditLogRow[]): string {
  const header = [
    'seq',
    'id',
    'occurred_at',
    'actor_email',
    'actor_user_id',
    'action',
    'document_title',
    'document_id',
    'target_email',
    'permission',
    'prev_hash',
    'entry_hash',
  ].join(',');

  const lines = logs.map((row) =>
    [
      escapeCsvCell(row.seq),
      escapeCsvCell(row.id),
      escapeCsvCell(row.occurred_at),
      escapeCsvCell(row.actor_email),
      escapeCsvCell(row.actor_user_id),
      escapeCsvCell(row.action),
      escapeCsvCell(row.document_title),
      escapeCsvCell(row.document_id),
      escapeCsvCell(row.target_email),
      escapeCsvCell(row.permission),
      escapeCsvCell(row.prev_hash),
      escapeCsvCell(row.entry_hash),
    ].join(',')
  );

  return [header, ...lines].join('\r\n');
}

function buildAuditFilterClause(req: Request, scopeOwnerUserId?: string) {
  const action = typeof req.query.action === 'string' ? req.query.action.trim() : '';
  const userQuery = typeof req.query.user === 'string' ? req.query.user.trim().toLowerCase() : '';
  const documentId = typeof req.query.documentId === 'string' ? req.query.documentId.trim() : '';
  const from = typeof req.query.from === 'string' ? req.query.from.trim() : '';
  const to = typeof req.query.to === 'string' ? req.query.to.trim() : '';

  const params: unknown[] = [];
  const clauses: string[] = [];

  if (scopeOwnerUserId) {
    clauses.push('(d.owner_id = ? OR (a.document_id IS NULL AND a.actor_user_id = ?))');
    params.push(scopeOwnerUserId, scopeOwnerUserId);
  }
  if (action) {
    clauses.push('a.action = ?');
    params.push(action);
  }
  if (userQuery) {
    clauses.push('(LOWER(a.actor_email) LIKE ? OR LOWER(COALESCE(a.target_email, \'\')) LIKE ? OR a.actor_user_id = ?)');
    params.push(`%${userQuery}%`, `%${userQuery}%`, userQuery);
  }
  if (documentId) {
    clauses.push('a.document_id = ?');
    params.push(documentId);
  }
  if (from) {
    clauses.push('a.occurred_at >= ?');
    params.push(from);
  }
  if (to) {
    clauses.push('a.occurred_at <= ?');
    params.push(to);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  return { whereSql, params };
}

export function createAuditRouter(db: DbAdapter): Router {
  const router = Router();
  router.use(requireAuth);

  // Admin-only global paginated & filterable audit trail
  router.get('/', requireAdmin, async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page ?? 1) || 1);
      const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 50) || 50));
      const offset = (page - 1) * limit;

      const { whereSql, params } = buildAuditFilterClause(req);

      const countRow = await db.get<{ total: number | string }>(
        `SELECT COUNT(*) AS total FROM audit_logs a ${whereSql}`,
        params
      );
      const total = Number(countRow?.total ?? 0);

      const logs = await db.all<AuditLogRow>(
        `SELECT a.* FROM audit_logs a ${whereSql} ORDER BY a.seq DESC LIMIT ? OFFSET ?`,
        [...params, limit, offset]
      );
      const verification = await verifyAuditChain(db);

      res.json({
        logs,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
        verification,
      });
    } catch (err) {
      next(err);
    }
  });

  // Admin-only CSV export
  router.get('/export', requireAdmin, async (req, res, next) => {
    try {
      const { whereSql, params } = buildAuditFilterClause(req);
      const logs = await db.all<AuditLogRow>(
        `SELECT a.* FROM audit_logs a ${whereSql} ORDER BY a.seq DESC LIMIT 5000`,
        params
      );

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="trustvault-audit-log.csv"');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).send(logsToCsv(logs));
    } catch (err) {
      next(err);
    }
  });

  // Authenticated user's own documents + auth audit trail
  router.get('/mine', async (req, res, next) => {
    try {
      const user = req.user!;
      const page = Math.max(1, Number(req.query.page ?? 1) || 1);
      const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 50) || 50));
      const offset = (page - 1) * limit;

      const { whereSql, params } = buildAuditFilterClause(req, user.id);

      const countRow = await db.get<{ total: number | string }>(
        `SELECT COUNT(*) AS total
         FROM audit_logs a
         LEFT JOIN documents d ON d.id = a.document_id
         ${whereSql}`,
        params
      );
      const total = Number(countRow?.total ?? 0);

      const logs = await db.all<AuditLogRow>(
        `SELECT a.*
         FROM audit_logs a
         LEFT JOIN documents d ON d.id = a.document_id
         ${whereSql}
         ORDER BY a.seq DESC
         LIMIT ? OFFSET ?`,
        [...params, limit, offset]
      );
      const verification = await verifyAuditChain(db);

      res.json({
        logs,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
        verification,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/mine/export', async (req, res, next) => {
    try {
      const user = req.user!;
      const { whereSql, params } = buildAuditFilterClause(req, user.id);
      const logs = await db.all<AuditLogRow>(
        `SELECT a.*
         FROM audit_logs a
         LEFT JOIN documents d ON d.id = a.document_id
         ${whereSql}
         ORDER BY a.seq DESC
         LIMIT 5000`,
        params
      );

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="trustvault-my-audit.csv"');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).send(logsToCsv(logs));
    } catch (err) {
      next(err);
    }
  });

  router.get('/verify', async (_req, res, next) => {
    try {
      const verification = await verifyAuditChain(db);
      res.json({ verification });
    } catch (err) {
      next(err);
    }
  });

  // Backwards-compatible alias delegating to the same authorizeDocumentAccess check
  router.get('/document/:id', async (req, res, next) => {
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
