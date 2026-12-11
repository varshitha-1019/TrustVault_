import type { AppConfig } from '../config.js';

export interface OutboxMessage {
  email: string;
  code: string;
  sentAt: string;
}

const testOutbox: OutboxMessage[] = [];

export function getTestMailOutbox(): readonly OutboxMessage[] {
  if (process.env.NODE_ENV !== 'test') return [];
  return testOutbox;
}

function parseSender(rawFrom: string): { name: string; email: string } {
  const m = /^(.*)<([^>]+)>$/.exec(rawFrom.trim());
  if (m) {
    return {
      name: m[1]!.trim().replace(/^["']|["']$/g, '') || 'TrustVault',
      email: m[2]!.trim(),
    };
  }
  return { name: 'TrustVault', email: rawFrom.trim() };
}

export function clearTestMailOutbox(): void {
  testOutbox.length = 0;
}

export async function sendVerificationCodeEmail(
  config: AppConfig,
  opts: { email: string; name: string; code: string }
): Promise<void> {
  if (config.emailProvider === 'brevo') {
    if (!config.brevoApiKey || !config.mailFrom) {
      throw new Error('Brevo mail provider is missing BREVO_API_KEY or MAIL_FROM');
    }

    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': config.brevoApiKey,
      },
      body: JSON.stringify({
        sender: parseSender(config.mailFrom),
        to: [{ email: opts.email, name: opts.name }],
        subject: `${opts.code} is your TrustVault verification code`,
        textContent: `Hi ${opts.name},\n\nYour TrustVault verification code is: ${opts.code}\n\nThis code expires in 10 minutes. If you did not create a TrustVault account, you can ignore this email.\n`,
        htmlContent: `<div style="font-family:sans-serif;max-width:480px;margin:auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
          <h2 style="margin:0 0 12px;color:#0f172a;">Verify your email for TrustVault</h2>
          <p style="color:#334155;font-size:14px;">Hi ${opts.name.replace(/[<>&"]/g, '')},</p>
          <p style="color:#334155;font-size:14px;">Enter this 6-digit code to finish signing in:</p>
          <div style="font-size:28px;font-weight:700;letter-spacing:6px;padding:14px 18px;background:#eef2ff;color:#312e81;border-radius:10px;text-align:center;margin:16px 0;">${opts.code}</div>
          <p style="color:#64748b;font-size:12px;">This code expires in 10 minutes.</p>
        </div>`,
      }),
    });

    if (!res.ok) {
      const bodyText = await res.text().catch(() => '');
      throw new Error(`Brevo email delivery failed (${res.status}): ${bodyText.slice(0, 200)}`);
    }
    return;
  }

  if (config.emailProvider === 'test' && config.nodeEnv === 'test') {
    testOutbox.push({
      email: opts.email,
      code: opts.code,
      sentAt: new Date().toISOString(),
    });
    return;
  }

  if (config.emailProvider === 'console' && !config.isProduction) {
    console.log(`[TrustVault DEV MAIL] Verification code for ${opts.email}: ${opts.code}`);
    return;
  }

  throw new Error('No email provider configured');
}
