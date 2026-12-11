import type { NextFunction, Request, Response } from 'express';
import { SignJWT, jwtVerify } from 'jose';
import type { AppConfig } from '../config.js';
import type { DbAdapter, UserRole } from '../db/types.js';

export const SESSION_COOKIE_NAME = 'tv_session';
export const JWT_ISSUER = 'trustvault';
export const JWT_AUDIENCE = 'trustvault';
export const JWT_EXPIRY = '8h';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export async function signSessionJwt(opts: {
  userId: string;
  sessionId: string;
  jwtSecret: string;
}): Promise<string> {
  const key = new TextEncoder().encode(opts.jwtSecret);
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(opts.userId)
    .setJti(opts.sessionId)
    .setIssuedAt()
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setExpirationTime(JWT_EXPIRY)
    .sign(key);
}

export async function verifySessionJwt(
  token: string,
  jwtSecret: string
): Promise<{ sub: string; jti: string } | null> {
  try {
    const key = new TextEncoder().encode(jwtSecret);
    const { payload } = await jwtVerify(token, key, {
      algorithms: ['HS256'],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
    if (typeof payload.sub !== 'string' || !payload.sub) return null;
    if (typeof payload.jti !== 'string' || !payload.jti) return null;
    return { sub: payload.sub, jti: payload.jti };
  } catch {
    return null;
  }
}

export function setSessionCookie(res: Response, jwtToken: string, config: AppConfig): void {
  res.cookie(SESSION_COOKIE_NAME, jwtToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/',
    maxAge: config.sessionTtlHours * 60 * 60 * 1000,
  });
}

export function clearSessionCookie(res: Response, config: AppConfig): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/',
  });
}

/**
 * Defense-in-depth CSRF guard:
 * 1. Requires the custom X-Requested-With header on all mutating API requests
 *    (simple HTML forms / cross-origin requests cannot attach custom headers).
 * 2. When an Origin header is present, verifies it against APP_ORIGIN (when set)
 *    or the trusted proxy/server Host (+ X-Forwarded-Proto when trustProxy is enabled).
 */
export function createCsrfGuard(config: Pick<AppConfig, 'appOrigin' | 'trustProxy'>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      next();
      return;
    }

    const xRequestedWith = req.get('x-requested-with');
    if (!xRequestedWith || xRequestedWith.trim().length === 0) {
      res.status(403).json({ error: 'Forbidden: missing X-Requested-With CSRF header' });
      return;
    }

    const origin = req.get('origin');
    if (!origin) {
      next();
      return;
    }

    let parsedOrigin: URL;
    try {
      parsedOrigin = new URL(origin);
    } catch {
      res.status(403).json({ error: 'Forbidden: invalid origin header' });
      return;
    }

    if (config.appOrigin) {
      if (parsedOrigin.origin !== config.appOrigin) {
        res.status(403).json({ error: 'Forbidden: origin does not match APP_ORIGIN' });
        return;
      }
      next();
      return;
    }

    const forwardedHost = config.trustProxy
      ? req.get('x-forwarded-host')?.split(',')[0]?.trim()
      : undefined;
    const host = forwardedHost || req.get('host');
    if (!host) {
      res.status(403).json({ error: 'Forbidden: missing host header' });
      return;
    }

    if (parsedOrigin.host !== host) {
      res.status(403).json({ error: 'Forbidden: cross-origin state mutation rejected' });
      return;
    }

    if (config.trustProxy) {
      const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
      if (forwardedProto && parsedOrigin.protocol !== `${forwardedProto}:`) {
        res.status(403).json({ error: 'Forbidden: origin protocol mismatch behind proxy' });
        return;
      }
    }

    next();
  };
}

export function attachSession(db: DbAdapter, config: AppConfig) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
      if (!rawToken || typeof rawToken !== 'string') {
        next();
        return;
      }

      const claims = await verifySessionJwt(rawToken, config.jwtSecret);
      if (!claims) {
        next();
        return;
      }

      const nowIso = new Date().toISOString();

      const row = await db.get<{
        session_id: string;
        expires_at: string;
        revoked_at: string | null;
        user_id: string;
        email: string;
        name: string;
        role: UserRole;
        email_verified: boolean | number;
      }>(
        `SELECT
           s.id AS session_id,
           s.expires_at,
           s.revoked_at,
           u.id AS user_id,
           u.email,
           u.name,
           u.role,
           u.email_verified
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.id = ? AND s.user_id = ?`,
        [claims.jti, claims.sub]
      );

      if (
        !row ||
        row.revoked_at !== null ||
        row.expires_at <= nowIso ||
        (config.emailVerification && !Boolean(row.email_verified))
      ) {
        next();
        return;
      }

      req.user = {
        id: row.user_id,
        email: row.email,
        name: row.name,
        role: row.role,
        sessionId: row.session_id,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (req.user.role !== 'admin') {
    res.status(403).json({ error: 'Admin access required' });
    return;
  }
  next();
}

export function getRequestContext(req: Request): Record<string, unknown> {
  return {
    ip: req.ip || req.socket.remoteAddress || 'unknown',
    userAgent: req.get('user-agent') || 'unknown',
  };
}
