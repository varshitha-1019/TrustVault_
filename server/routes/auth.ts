import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import type { DbAdapter, EmailOtpRow, UserRow } from '../db/types.js';
import {
  clearSessionCookie,
  getRequestContext,
  requireAuth,
  setSessionCookie,
  signSessionJwt,
} from '../security/auth.js';
import { hashPassword, sha256Hex, verifyPassword } from '../security/crypto.js';
import { createAuthRateLimiter } from '../security/rateLimit.js';
import { appendAuditEvent } from '../services/audit.js';
import { sendVerificationCodeEmail } from '../services/mail.js';

const OTP_EXPIRY_MS = 10 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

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

const verifyEmailSchema = z
  .object({
    email: z.string().trim().email().max(254),
    code: z.string().trim().regex(/^\d{6}$/),
  })
  .strict();

const resendCodeSchema = z
  .object({
    email: z.string().trim().email().max(254),
  })
  .strict();

// Precomputed scrypt hash for constant-time dummy check when user email does not exist
const DUMMY_PASSWORD_HASH =
  'scrypt$16384$8$1$00000000000000000000000000000000$' + '0'.repeat(128);

function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

function hashOtpCode(secret: string, userId: string, code: string): string {
  return crypto.createHmac('sha256', secret).update(`${userId}:${code}`).digest('hex');
}

function verifyOtpConstantTime(expectedHex: string, candidateHex: string): boolean {
  if (!expectedHex || !candidateHex || expectedHex.length !== candidateHex.length) {
    return false;
  }
  const a = Buffer.from(expectedHex, 'hex');
  const b = Buffer.from(candidateHex, 'hex');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

async function issueOtpForUser(
  db: DbAdapter,
  config: AppConfig,
  user: { id: string; email: string; name: string }
): Promise<void> {
  const code = generateOtpCode();
  const codeHash = hashOtpCode(config.jwtSecret, user.id, code);
  const now = new Date();
  const nowIso = now.toISOString();
  const expiresIso = new Date(now.getTime() + OTP_EXPIRY_MS).toISOString();
  const otpId = crypto.randomUUID();

  await db.transaction(async (tx) => {
    await tx.run('DELETE FROM email_otps WHERE user_id = ?', [user.id]);
    await tx.run(
      `INSERT INTO email_otps (id, user_id, code_hash, expires_at, attempts, last_sent_at, created_at)
       VALUES (?, ?, ?, ?, 0, ?, ?)`,
      [otpId, user.id, codeHash, expiresIso, nowIso, nowIso]
    );
  });

  await sendVerificationCodeEmail(config, {
    email: user.email,
    name: user.name,
    code,
  });
}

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
      const now = new Date();
      const nowIso = now.toISOString();
      const verifiedOnCreate = !config.emailVerification;
      const dbVerifiedVal = db.dialect === 'postgres' ? verifiedOnCreate : verifiedOnCreate ? 1 : 0;

      if (config.emailVerification) {
        const code = generateOtpCode();
        const codeHash = hashOtpCode(config.jwtSecret, userId, code);
        const otpId = crypto.randomUUID();
        const otpExpiresIso = new Date(now.getTime() + OTP_EXPIRY_MS).toISOString();

        await db.transaction(async (tx) => {
          await tx.run(
            `INSERT INTO users (id, email, name, password_hash, role, email_verified, created_at)
             VALUES (?, ?, ?, ?, 'user', ?, ?)`,
            [userId, email, name, passwordHash, dbVerifiedVal, nowIso]
          );

          await tx.run(
            `INSERT INTO email_otps (id, user_id, code_hash, expires_at, attempts, last_sent_at, created_at)
             VALUES (?, ?, ?, ?, 0, ?, ?)`,
            [otpId, userId, codeHash, otpExpiresIso, nowIso, nowIso]
          );

          await appendAuditEvent(tx, {
            actorUserId: userId,
            actorEmail: email,
            action: 'signup',
            metadata: { ...getRequestContext(req), verificationRequired: true },
          });
        });

        await sendVerificationCodeEmail(config, { email, name, code });

        res.status(201).json({
          requiresVerification: true,
          email,
          message: 'Check your email for a 6-digit verification code.',
        });
        return;
      }

      const sessionId = crypto.randomUUID();
      const jwtToken = await signSessionJwt({
        userId,
        sessionId,
        jwtSecret: config.jwtSecret,
      });
      const tokenHash = sha256Hex(jwtToken);
      const expiresIso = new Date(now.getTime() + config.sessionTtlHours * 3600 * 1000).toISOString();

      await db.transaction(async (tx) => {
        await tx.run(
          `INSERT INTO users (id, email, name, password_hash, role, email_verified, created_at)
           VALUES (?, ?, ?, ?, 'user', ?, ?)`,
          [userId, email, name, passwordHash, dbVerifiedVal, nowIso]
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

      setSessionCookie(res, jwtToken, config);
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

      if (config.emailVerification && !Boolean(user.email_verified)) {
        const latestOtp = await db.get<EmailOtpRow>(
          'SELECT * FROM email_otps WHERE user_id = ? ORDER BY created_at DESC LIMIT 1',
          [user.id]
        );
        const withinCooldown =
          latestOtp && Date.now() - Date.parse(latestOtp.last_sent_at) < OTP_RESEND_COOLDOWN_MS;
        if (!withinCooldown) {
          await issueOtpForUser(db, config, user);
        }
        res.status(403).json({
          error: 'Please verify your email',
          requiresVerification: true,
          email: user.email,
        });
        return;
      }

      const sessionId = crypto.randomUUID();
      const jwtToken = await signSessionJwt({
        userId: user.id,
        sessionId,
        jwtSecret: config.jwtSecret,
      });
      const tokenHash = sha256Hex(jwtToken);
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

      setSessionCookie(res, jwtToken, config);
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

  router.post('/verify-email', authLimiter, async (req, res, next) => {
    try {
      const parsed = verifyEmailSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Valid email and 6-digit code are required' });
        return;
      }

      const email = parsed.data.email.toLowerCase();
      const code = parsed.data.code;
      const user = await db.get<UserRow>('SELECT * FROM users WHERE email = ?', [email]);

      if (!user) {
        await db.transaction(async (tx) => {
          await appendAuditEvent(tx, {
            actorUserId: null,
            actorEmail: email,
            action: 'login_failed',
            metadata: { ...getRequestContext(req), reason: 'otp_unknown_email' },
          });
        });
        res.status(401).json({ error: 'Invalid or expired verification code' });
        return;
      }

      if (Boolean(user.email_verified)) {
        res.status(400).json({ error: 'Email is already verified. Please sign in.' });
        return;
      }

      const otp = await db.get<EmailOtpRow>(
        'SELECT * FROM email_otps WHERE user_id = ? ORDER BY created_at DESC LIMIT 1',
        [user.id]
      );

      if (!otp) {
        await db.transaction(async (tx) => {
          await appendAuditEvent(tx, {
            actorUserId: user.id,
            actorEmail: user.email,
            action: 'login_failed',
            metadata: { ...getRequestContext(req), reason: 'otp_missing' },
          });
        });
        res.status(401).json({ error: 'Invalid or expired verification code' });
        return;
      }

      if (otp.attempts >= OTP_MAX_ATTEMPTS || !otp.code_hash) {
        await db.transaction(async (tx) => {
          await appendAuditEvent(tx, {
            actorUserId: user.id,
            actorEmail: user.email,
            action: 'login_failed',
            metadata: { ...getRequestContext(req), reason: 'otp_max_attempts_exceeded' },
          });
        });
        res.status(429).json({ error: 'Too many wrong attempts. Please request a new code.' });
        return;
      }

      if (Date.parse(otp.expires_at) <= Date.now()) {
        await db.transaction(async (tx) => {
          await appendAuditEvent(tx, {
            actorUserId: user.id,
            actorEmail: user.email,
            action: 'login_failed',
            metadata: { ...getRequestContext(req), reason: 'otp_expired' },
          });
        });
        res.status(401).json({ error: 'Verification code expired. Please request a new code.' });
        return;
      }

      const candidateHash = hashOtpCode(config.jwtSecret, user.id, code);
      const matches = verifyOtpConstantTime(otp.code_hash, candidateHash);

      if (!matches) {
        const nextAttempts = otp.attempts + 1;
        await db.transaction(async (tx) => {
          await tx.run('UPDATE email_otps SET attempts = ?, code_hash = ? WHERE id = ?', [
            nextAttempts,
            nextAttempts >= OTP_MAX_ATTEMPTS ? '' : otp.code_hash,
            otp.id,
          ]);
          await appendAuditEvent(tx, {
            actorUserId: user.id,
            actorEmail: user.email,
            action: 'login_failed',
            metadata: {
              ...getRequestContext(req),
              reason: 'invalid_otp',
              attempt: nextAttempts,
            },
          });
        });
        res.status(401).json({ error: 'Invalid or expired verification code' });
        return;
      }

      const sessionId = crypto.randomUUID();
      const jwtToken = await signSessionJwt({
        userId: user.id,
        sessionId,
        jwtSecret: config.jwtSecret,
      });
      const tokenHash = sha256Hex(jwtToken);
      const now = new Date();
      const nowIso = now.toISOString();
      const expiresIso = new Date(now.getTime() + config.sessionTtlHours * 3600 * 1000).toISOString();
      const verifiedVal = db.dialect === 'postgres' ? true : 1;

      await db.transaction(async (tx) => {
        await tx.run('UPDATE users SET email_verified = ? WHERE id = ?', [verifiedVal, user.id]);
        await tx.run('DELETE FROM email_otps WHERE user_id = ?', [user.id]);
        await tx.run(
          `INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at, revoked_at)
           VALUES (?, ?, ?, ?, ?, NULL)`,
          [sessionId, user.id, tokenHash, nowIso, expiresIso]
        );
        await appendAuditEvent(tx, {
          actorUserId: user.id,
          actorEmail: user.email,
          action: 'login',
          metadata: { ...getRequestContext(req), via: 'email_otp' },
        });
      });

      setSessionCookie(res, jwtToken, config);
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

  router.post('/resend-code', authLimiter, async (req, res, next) => {
    try {
      const parsed = resendCodeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Valid email is required' });
        return;
      }

      const email = parsed.data.email.toLowerCase();
      const genericResponse = {
        ok: true,
        message: 'If that email exists, a code was sent.',
      };

      const user = await db.get<UserRow>('SELECT * FROM users WHERE email = ?', [email]);
      if (!user || Boolean(user.email_verified)) {
        res.json(genericResponse);
        return;
      }

      const latestOtp = await db.get<EmailOtpRow>(
        'SELECT * FROM email_otps WHERE user_id = ? ORDER BY created_at DESC LIMIT 1',
        [user.id]
      );
      if (latestOtp) {
        const elapsedMs = Date.now() - Date.parse(latestOtp.last_sent_at);
        if (elapsedMs < OTP_RESEND_COOLDOWN_MS) {
          const retryAfterSeconds = Math.max(
            1,
            Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsedMs) / 1000)
          );
          res.status(429).json({
            error: `Please wait ${retryAfterSeconds} seconds before requesting another code.`,
            retryAfterSeconds,
          });
          return;
        }
      }

      await issueOtpForUser(db, config, user);
      res.json(genericResponse);
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', async (req, res, next) => {
    try {
      if (req.user) {
        const user = req.user;
        await db.transaction(async (tx) => {
          await tx.run('DELETE FROM sessions WHERE id = ?', [user.sessionId]);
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
