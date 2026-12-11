import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import multer from 'multer';
import type { AppConfig } from './config.js';
import type { DbAdapter } from './db/types.js';
import { createAuditRouter } from './routes/audit.js';
import { createAuthRouter } from './routes/auth.js';
import { createDocumentsRouter } from './routes/documents.js';
import { createDocumentSharesRouter, createShareTokenRouter } from './routes/shares.js';
import { attachSession, createCsrfGuard } from './security/auth.js';
import { hashPassword } from './security/crypto.js';
import { appendAuditEvent } from './services/audit.js';

export async function seedAdminIfConfigured(db: DbAdapter, config: AppConfig): Promise<void> {
  if (!config.adminSeed) return;

  const existing = await db.get<{ id: string }>('SELECT id FROM users WHERE email = ?', [
    config.adminSeed.email,
  ]);
  if (existing) return;

  const passwordHash = await hashPassword(config.adminSeed.password);
  const adminId = crypto.randomUUID();
  const nowIso = new Date().toISOString();

  await db.transaction(async (tx) => {
    const verifiedVal = db.dialect === 'postgres' ? true : 1;
    await tx.run(
      `INSERT INTO users (id, email, name, password_hash, role, email_verified, created_at)
       VALUES (?, ?, ?, ?, 'admin', ?, ?)`,
      [adminId, config.adminSeed!.email, config.adminSeed!.name, passwordHash, verifiedVal, nowIso]
    );
    await appendAuditEvent(tx, {
      actorUserId: adminId,
      actorEmail: config.adminSeed!.email,
      action: 'signup',
      metadata: { seededAdmin: true },
    });
  });
}

export function createApp(db: DbAdapter, config: AppConfig): express.Express {
  if (config.isProduction && !config.emailProviderConfigured) {
    console.warn(
      '[TrustVault WARNING] No production email provider configured (set EMAIL_PROVIDER=brevo, BREVO_API_KEY, and MAIL_FROM). Email verification is disabled so signups remain usable.'
    );
  }

  const app = express();

  app.set('etag', false);
  app.set('trust proxy', config.trustProxy);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'blob:', 'data:'],
          frameSrc: ["'self'", 'blob:'],
          objectSrc: ["'self'", 'blob:'],
          connectSrc: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'no-referrer' },
      hsts: config.isProduction
        ? { maxAge: 31536000, includeSubDomains: true }
        : false,
    })
  );

  app.use((_req, res, next) => {
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
    );
    next();
  });

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // Prevent caching of any authenticated API response
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  app.use('/api', createCsrfGuard(config));
  app.use('/api', attachSession(db, config));

  app.get('/api/health', async (_req, res, next) => {
    try {
      await db.get('SELECT 1 AS ok');
      res.json({ status: 'ok', service: 'TrustVault' });
    } catch (err) {
      next(err);
    }
  });

  app.use('/api/auth', createAuthRouter(db, config));
  app.use('/api/documents/:id/shares', createDocumentSharesRouter(db));
  app.use('/api/documents', createDocumentsRouter(db, config));
  app.use('/api/shares/token', createShareTokenRouter(db));
  app.use('/api/audit', createAuditRouter(db));

  // Unknown API endpoints return JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Serve built client assets in production (or when dist/public exists)
  const publicDir = path.resolve(process.cwd(), 'dist/public');
  if (fs.existsSync(publicDir)) {
    app.use(express.static(publicDir, { index: false }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(publicDir, 'index.html'));
    });
  }

  // Centralized error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({
          error: `File exceeds maximum allowed size (${Math.round(config.maxUploadBytes / (1024 * 1024))} MB)`,
        });
        return;
      }
      res.status(400).json({ error: err.message });
      return;
    }

    console.error('[TrustVault Error]', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
