export interface RateLimitCheckResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface RateLimitBucket {
  failures: number;
  windowStartMs: number;
  blockedUntilMs: number;
}

const MAX_BUCKETS = 2000;

export class AuthRateLimiter {
  private readonly buckets = new Map<string, RateLimitBucket>();
  private readonly maxAttempts: number;
  private readonly windowMs: number;
  private readonly blockDurationMs: number;

  constructor(options?: {
    maxAttempts?: number;
    windowMs?: number;
    blockDurationMs?: number;
  }) {
    this.maxAttempts = options?.maxAttempts ?? 5;
    this.windowMs = options?.windowMs ?? 15 * 60 * 1000;
    this.blockDurationMs = options?.blockDurationMs ?? 15 * 60 * 1000;
  }

  private prune(nowMs: number): void {
    if (this.buckets.size < MAX_BUCKETS) {
      return;
    }
    for (const [key, bucket] of this.buckets.entries()) {
      const windowExpired = nowMs - bucket.windowStartMs > this.windowMs;
      const blockExpired = bucket.blockedUntilMs <= nowMs;
      if (windowExpired && blockExpired) {
        this.buckets.delete(key);
      }
    }
  }

  check(key: string, nowMs = Date.now()): RateLimitCheckResult {
    const bucket = this.buckets.get(key);
    if (!bucket) {
      return { allowed: true, remaining: this.maxAttempts, retryAfterSeconds: 0 };
    }

    if (bucket.blockedUntilMs > nowMs) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((bucket.blockedUntilMs - nowMs) / 1000)),
      };
    }

    if (nowMs - bucket.windowStartMs > this.windowMs) {
      this.buckets.delete(key);
      return { allowed: true, remaining: this.maxAttempts, retryAfterSeconds: 0 };
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxAttempts - bucket.failures),
      retryAfterSeconds: 0,
    };
  }

  recordFailure(key: string, nowMs = Date.now()): RateLimitCheckResult {
    this.prune(nowMs);
    const existing = this.buckets.get(key);

    if (!existing || (nowMs - existing.windowStartMs > this.windowMs && existing.blockedUntilMs <= nowMs)) {
      const next: RateLimitBucket = {
        failures: 1,
        windowStartMs: nowMs,
        blockedUntilMs: this.maxAttempts <= 1 ? nowMs + this.blockDurationMs : 0,
      };
      this.buckets.set(key, next);
      return this.check(key, nowMs);
    }

    if (existing.blockedUntilMs > nowMs) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.blockedUntilMs - nowMs) / 1000)),
      };
    }

    existing.failures += 1;
    if (existing.failures >= this.maxAttempts) {
      existing.blockedUntilMs = nowMs + this.blockDurationMs;
    }
    this.buckets.set(key, existing);
    return this.check(key, nowMs);
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }

  clearAll(): void {
    this.buckets.clear();
  }
}

export const loginRateLimiter = new AuthRateLimiter({
  maxAttempts: 5,
  windowMs: 15 * 60 * 1000,
  blockDurationMs: 15 * 60 * 1000,
});

export const setupRateLimiter = new AuthRateLimiter({
  maxAttempts: 5,
  windowMs: 15 * 60 * 1000,
  blockDurationMs: 15 * 60 * 1000,
});

export function buildRateLimitKey(clientIp: string | undefined, email?: string): string {
  const ipPart = (clientIp || 'unknown').trim().slice(0, 64);
  const emailPart = (email || '').trim().toLowerCase().slice(0, 128);
  return emailPart ? `${ipPart}:${emailPart}` : ipPart;
}
