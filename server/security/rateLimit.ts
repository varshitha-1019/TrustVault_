import type { NextFunction, Request, Response } from 'express';

interface Bucket {
  timestamps: number[];
}

export function createAuthRateLimiter(opts: { windowMs: number; maxAttempts: number }) {
  const buckets = new Map<string, Bucket>();

  function checkAndRecord(key: string, now: number): { limited: boolean; retryAfterSec: number } {
    const cutoff = now - opts.windowMs;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { timestamps: [] };
      buckets.set(key, bucket);
    }
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

    if (bucket.timestamps.length >= opts.maxAttempts) {
      const oldest = bucket.timestamps[0]!;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + opts.windowMs - now) / 1000));
      return { limited: true, retryAfterSec };
    }

    bucket.timestamps.push(now);
    return { limited: false, retryAfterSec: 0 };
  }

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const compositeKey = `${ip}:${rawEmail || '_'}`;
    const ipOnlyKey = `ip:${ip}`;

    const byIpEmail = checkAndRecord(compositeKey, now);
    if (byIpEmail.limited) {
      res.setHeader('Retry-After', String(byIpEmail.retryAfterSec));
      res.status(429).json({
        error: 'Too many authentication attempts. Please try again later.',
      });
      return;
    }

    // Higher aggregate ceiling per IP across multiple emails
    const cutoff = now - opts.windowMs;
    let ipBucket = buckets.get(ipOnlyKey);
    if (!ipBucket) {
      ipBucket = { timestamps: [] };
      buckets.set(ipOnlyKey, ipBucket);
    }
    ipBucket.timestamps = ipBucket.timestamps.filter((ts) => ts > cutoff);
    const ipCeiling = Math.max(opts.maxAttempts * 3, opts.maxAttempts + 5);
    if (ipBucket.timestamps.length >= ipCeiling) {
      const oldest = ipBucket.timestamps[0]!;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + opts.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: 'Too many authentication attempts from this IP. Please try again later.',
      });
      return;
    }
    ipBucket.timestamps.push(now);

    next();
  };
}
