import path from 'node:path';

export type EmailProvider = 'brevo' | 'console' | 'test' | 'none';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  isProduction: boolean;
  dataDir: string;
  databaseUrl?: string;
  appOrigin?: string;
  jwtSecret: string;
  sessionTtlHours: number;
  maxUploadBytes: number;
  trustProxy: boolean | number;
  authRateLimitWindowMs: number;
  authRateLimitMax: number;
  emailProvider: EmailProvider;
  emailProviderConfigured: boolean;
  emailVerification: boolean;
  brevoApiKey?: string;
  mailFrom?: string;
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

export function isStrongJwtSecret(secret: string): boolean {
  if (!secret || secret.length < 32) return false;
  const lower = secret.toLowerCase();
  if (
    lower.includes('change-me') ||
    lower.includes('replace-me') ||
    lower.includes('trustvault-dev-jwt-secret') ||
    /^(.)\1+$/.test(secret)
  ) {
    return false;
  }
  return true;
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
  if (!isStrongJwtSecret(config.jwtSecret)) {
    throw new Error(
      'Production startup refused: JWT_SECRET must be >= 32 characters and not a placeholder.'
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
  const isTest = nodeEnv === 'test';
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;

  const trustProxyEnv = process.env.TRUST_PROXY?.trim().toLowerCase();
  const trustProxy: boolean | number =
    trustProxyEnv === 'false'
      ? false
      : trustProxyEnv === 'true' || isProduction
        ? 1
        : false;

  const brevoApiKey = process.env.BREVO_API_KEY?.trim() || undefined;
  const mailFrom = process.env.MAIL_FROM?.trim() || undefined;
  const rawProvider = process.env.EMAIL_PROVIDER?.trim().toLowerCase();

  let emailProvider: EmailProvider = 'none';
  if (rawProvider === 'brevo' && brevoApiKey && mailFrom) {
    emailProvider = 'brevo';
  } else if (rawProvider === 'console' && !isProduction) {
    emailProvider = 'console';
  } else if (rawProvider === 'test' && isTest) {
    emailProvider = 'test';
  } else if (!rawProvider) {
    if (isTest) {
      emailProvider = 'test';
    } else if (!isProduction) {
      emailProvider = 'console';
    }
  }

  const emailProviderConfigured = isProduction
    ? emailProvider === 'brevo' && Boolean(brevoApiKey) && Boolean(mailFrom)
    : emailProvider !== 'none';

  const verificationEnv = process.env.EMAIL_VERIFICATION?.trim().toLowerCase();
  let emailVerification = false;
  if (isProduction) {
    emailVerification = emailProviderConfigured && verificationEnv !== 'off';
  } else if (isTest) {
    emailVerification = verificationEnv === 'on';
  } else {
    emailVerification = verificationEnv !== 'off' && emailProviderConfigured;
  }

  const jwtSecret =
    process.env.JWT_SECRET?.trim() ||
    (isProduction ? '' : 'trustvault-dev-jwt-secret-must-be-at-least-32-chars!');

  return {
    port: Number(process.env.PORT ?? 3000),
    nodeEnv,
    isProduction,
    dataDir: path.resolve(process.env.DATA_DIR ?? './data'),
    databaseUrl: process.env.DATABASE_URL?.trim() || undefined,
    appOrigin: parseAppOrigin(process.env.APP_ORIGIN),
    jwtSecret,
    sessionTtlHours: Number(process.env.SESSION_TTL_HOURS ?? 8),
    maxUploadBytes: Number(process.env.MAX_UPLOAD_BYTES ?? 10 * 1024 * 1024),
    trustProxy,
    authRateLimitWindowMs: Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS ?? 15 * 60 * 1000),
    authRateLimitMax: Number(process.env.AUTH_RATE_LIMIT_MAX ?? 20),
    emailProvider,
    emailProviderConfigured,
    emailVerification,
    brevoApiKey,
    mailFrom,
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
