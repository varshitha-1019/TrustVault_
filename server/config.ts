import path from 'node:path';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  isProduction: boolean;
  dataDir: string;
  databaseUrl?: string;
  sessionTtlHours: number;
  maxUploadBytes: number;
  trustProxy: boolean;
  authRateLimitWindowMs: number;
  authRateLimitMax: number;
  adminSeed?: {
    email: string;
    password: string;
    name: string;
  };
}

export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;

  return {
    port: Number(process.env.PORT ?? 3000),
    nodeEnv,
    isProduction: nodeEnv === 'production',
    dataDir: path.resolve(process.env.DATA_DIR ?? './data'),
    databaseUrl: process.env.DATABASE_URL?.trim() || undefined,
    sessionTtlHours: Number(process.env.SESSION_TTL_HOURS ?? 24),
    maxUploadBytes: Number(process.env.MAX_UPLOAD_BYTES ?? 10 * 1024 * 1024), // 10 MB default cap
    trustProxy: process.env.TRUST_PROXY === 'true',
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
