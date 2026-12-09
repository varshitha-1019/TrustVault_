import path from 'node:path';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  isProduction: boolean;
  dataDir: string;
  databaseUrl?: string;
  appOrigin?: string;
  sessionTtlHours: number;
  maxUploadBytes: number;
  trustProxy: boolean | number;
  authRateLimitWindowMs: number;
  authRateLimitMax: number;
  adminSeed?: {
    email: string;
    password: string;
    name: string;
  };
}

function parseAppOrigin(raw?: string): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('APP_ORIGIN must use http:// or https://');
  }
  return parsed.origin;
}

export function isStrongPassword(password: string): boolean {
  if (password.length < 12) return false;
  const lower = password.toLowerCase();
  if (lower.includes('change-me') || lower.includes('password') || password === 'AdminVault!2026') {
    return false;
  }
  let classes = 0;
  if (/[a-z]/.test(password)) classes++;
  if (/[A-Z]/.test(password)) classes++;
  if (/[0-9]/.test(password)) classes++;
  if (/[^a-zA-Z0-9]/.test(password)) classes++;
  return classes >= 3;
}

export function validateProductionConfig(config: AppConfig): void {
  if (!config.isProduction) return;

  if (!config.databaseUrl) {
    throw new Error(
      'Production startup refused: DATABASE_URL is required (SQLite is disabled in production).'
    );
  }
  if (!config.appOrigin) {
    throw new Error(
      'Production startup refused: APP_ORIGIN is required (e.g. https://trustvault.onrender.com).'
    );
  }
  if (!config.adminSeed?.email || !config.adminSeed?.password) {
    throw new Error(
      'Production startup refused: ADMIN_EMAIL and ADMIN_PASSWORD must be configured.'
    );
  }
  if (!isStrongPassword(config.adminSeed.password)) {
    throw new Error(
      'Production startup refused: ADMIN_PASSWORD must be >= 12 chars with mixed character classes and not a placeholder.'
    );
  }
}

export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const isProduction = nodeEnv === 'production';
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;

  // Behind Render/Railway/Fly proxies, trust 1 proxy hop by default in production
  const trustProxyEnv = process.env.TRUST_PROXY?.trim().toLowerCase();
  const trustProxy: boolean | number =
    trustProxyEnv === 'false'
      ? false
      : trustProxyEnv === 'true' || isProduction
        ? 1
        : false;

  return {
    port: Number(process.env.PORT ?? 3000),
    nodeEnv,
    isProduction,
    dataDir: path.resolve(process.env.DATA_DIR ?? './data'),
    databaseUrl: process.env.DATABASE_URL?.trim() || undefined,
    appOrigin: parseAppOrigin(process.env.APP_ORIGIN),
    sessionTtlHours: Number(process.env.SESSION_TTL_HOURS ?? 24),
    maxUploadBytes: Number(process.env.MAX_UPLOAD_BYTES ?? 10 * 1024 * 1024), // 10 MB default cap
    trustProxy,
    authRateLimitWindowMs: Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS ?? 15 * 60 * 1000),
    authRateLimitMax: Number(process.env.AUTH_RATE_LIMIT_MAX ?? 20),
    adminSeed:
      adminEmail && adminPassword
        ? {
            email: adminEmail,
            password: adminPassword,
            name: process.env.ADMIN_NAME?.trim() || 'TrustVault Admin',
          }
        : undefined,
  };
}
