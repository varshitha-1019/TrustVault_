import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import type { DbAdapter, UserRow } from '../db/types.js';
import {
  clearSessionCookie,
  getRequestContext,
  requireAuth,
  setSessionCookie,
} from '../security/auth.js';
import {
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '../security/crypto.js';
import { createAuthRateLimiter } from '../security/rateLimit.js';
import { appendAuditEvent } from '../services/audit.js';

const signupSchema = z
  .object({
    email: z.string().trim().email().max(254),
    name: z.string().trim().min(1).max(100),
    password: z.string().min(8).max(128),
  })
  .strict();

const loginSchema = z
  .object({
    email: z.string().trim().email().max(254),
    password: z.string().min(1).max(128),
  })
  .strict();

// Precomputed scrypt hash for constant-time dummy check when user email does not exist
const DUMMY_PASSWORD_HASH =
  'scrypt$16384$8$1$00000000000000000000000000000000$' + '0'.repeat(128);

export function createAuthRouter(db: DbAdapter, config: AppConfig): Router {
  const router = Router();
  const authLimiter = createAuthRateLimiter({
    windowMs: config.authRateLimitWindowMs,
    maxAttempts: config.authRateLimitMax,
  });

  router.post('/signup', authLimiter, async (req, res, next) => {
    try {
      const parsed = signupSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid signup details',
          details: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const email = parsed.data.email.toLowerCase();
      const name = parsed.data.name;
      const password = parsed.data.password;

      const existing = await db.get<{ id: string }>('SELECT id FROM users WHERE email = ?', [email]);
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists' });
        return;
      }

      const passwordHash = await hashPassword(password);
      const userId = crypto.randomUUID();
      const sessionId = crypto.randomUUID();
      const rawToken = generateOpaqueToken(32);
      const tokenHash = sha256Hex(rawToken);
      const now = new Date();
      const nowIso = now.toISOString();
      const expiresIso = new Date(now.getTime() + config.sessionTtlHours * 3600 * 1000).toISOString();

      await db.transaction(async (tx) => {
        await tx.run(
          `INSERT INTO users (id, email, name, password_hash, role, created_at)
           VALUES (?, ?, ?, ?, 'user', ?)`,
          [userId, email, name, passwordHash, nowIso]
        );

        await tx.run(
          `INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at, revoked_at)
           VALUES (?, ?, ?, ?, ?, NULL)`,
          [sessionId, userId, tokenHash, nowIso, expiresIso]
        );

        await appendAuditEvent(tx, {
          actorUserId: userId,
          actorEmail: email,
          action: 'signup',
          metadata: getRequestContext(req),
        });
      });

      setSessionCookie(res, rawToken, config);
      res.status(201).json({
        user: {
          id: userId,
          email,
          name,
          role: 'user',
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', authLimiter, async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Valid email and password are required' });
        return;
      }

      const email = parsed.data.email.toLowerCase();
      const password = parsed.data.password;

      const user = await db.get<UserRow>('SELECT * FROM users WHERE email = ?', [email]);
      const valid = await verifyPassword(password, user?.password_hash ?? DUMMY_PASSWORD_HASH);

      if (!user || !valid) {
        await db.transaction(async (tx) => {
          await appendAuditEvent(tx, {
            actorUserId: user?.id ?? null,
            actorEmail: email,
            action: 'login_failed',
            metadata: getRequestContext(req),
          });
        });
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }

      const sessionId = crypto.randomUUID();
      const rawToken = generateOpaqueToken(32);
      const tokenHash = sha256Hex(rawToken);
      const now = new Date();
      const nowIso = now.toISOString();
      const expiresIso = new Date(now.getTime() + config.sessionTtlHours * 3600 * 1000).toISOString();

      await db.transaction(async (tx) => {
        await tx.run(
          `INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at, revoked_at)
           VALUES (?, ?, ?, ?, ?, NULL)`,
          [sessionId, user.id, tokenHash, nowIso, expiresIso]
        );

        await appendAuditEvent(tx, {
          actorUserId: user.id,
          actorEmail: user.email,
          action: 'login',
          metadata: getRequestContext(req),
        });
      });

      setSessionCookie(res, rawToken, config);
      res.json({
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', async (req, res, next) => {
    try {
      if (req.user) {
        const user = req.user;
        const nowIso = new Date().toISOString();
        await db.transaction(async (tx) => {
          await tx.run('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', [
            nowIso,
            user.sessionId,
          ]);
          await appendAuditEvent(tx, {
            actorUserId: user.id,
            actorEmail: user.email,
            action: 'logout',
            metadata: getRequestContext(req),
          });
        });
      }
      clearSessionCookie(res, config);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/session', (req, res) => {
    if (!req.user) {
      res.json({ user: null });
      return;
    }
    res.json({
      user: {
        id: req.user.id,
        email: req.user.email,
        name: req.user.name,
        role: req.user.role,
      },
    });
  });

  router.get('/me', requireAuth, (req, res) => {
    const user = req.user!;
    res.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    });
  });

  return router;
}
