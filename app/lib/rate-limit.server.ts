/**
 * Basic in-memory rate limiting (fixed window per key).
 *
 * IN-MEMORY ONLY — state lives in one Node process and is NOT shared
 * between Netlify instances / deploys. This is a baseline mitigation
 * against accidental floods and cheap abuse, not a distributed rate
 * limiter. If enforcement must survive horizontal scaling, move the
 * counters to a shared store (e.g. Redis/Upstash) behind this same
 * `check()` interface.
 *
 * Ordering rule (see call sites): the webhook checks the signature
 * BEFORE this limiter, and the create route checks it AFTER the user
 * is known. Rationale is documented at each call site.
 */

export interface RateLimitResult {
  allowed: boolean;
  /** Requests left in the current window (0 when denied). */
  remaining: number;
  /** Epoch ms when the current window resets. */
  resetAt: number;
  /** Seconds until the window resets (0 when allowed). */
  retryAfterSeconds: number;
}

export interface RateLimiter {
  check(key: string): RateLimitResult;
  /** Drop all counters (tests / support only). */
  clear(): void;
}

export function createRateLimiter(
  options: { limit: number; windowMs: number },
  now: () => number = Date.now,
): RateLimiter {
  const { limit, windowMs } = options;
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return {
    check(key: string): RateLimitResult {
      const nowMs = now();
      if (buckets.size > 10000) for (const [k, v] of buckets) if (nowMs >= v.resetAt) buckets.delete(k);
      let bucket = buckets.get(key);
      if (!bucket || nowMs >= bucket.resetAt) {
        bucket = { count: 0, resetAt: nowMs + windowMs };
        buckets.set(key, bucket);
      }
      bucket.count += 1;
      const allowed = bucket.count <= limit;
      return {
        allowed,
        remaining: Math.max(0, limit - bucket.count),
        resetAt: bucket.resetAt,
        retryAfterSeconds: allowed
          ? 0
          : Math.max(1, Math.ceil((bucket.resetAt - nowMs) / 1000)),
      };
    },

    clear(): void {
      buckets.clear();
    },
  };
}

/**
 * Best-effort client IP. Netlify sets `x-nf-client-connection-ip`;
 * otherwise the first `x-forwarded-for` entry (closest client) is
 * used. NOTE: `x-forwarded-for` is client-controllable, so a per-IP
 * bucket alone is spoofable — it bounds volume, it does not
 * authenticate. The webhook therefore rate-limits only AFTER a valid
 * iPaymu signature (see its call site).
 */
export function getClientIp(request: Request): string {
  const vercelIp = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip");
  if (vercelIp?.trim()) return vercelIp.trim();
  const netlifyIp = request.headers.get("x-nf-client-connection-ip");
  if (netlifyIp?.trim()) return netlifyIp.trim();
  const forwarded = request.headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  if (first) return first;
  return "unknown";
}

export function rateLimitExceededResponse(
  result: RateLimitResult,
): Response {
  return Response.json(
    { error: "RATE_LIMITED", retryAfterSeconds: result.retryAfterSeconds },
    {
      status: 429,
      headers: { "retry-after": String(result.retryAfterSeconds) },
    },
  );
}

/**
 * iPaymu webhook: 60 req/min per IP. Deliberately loose — a payment
 * produces only a handful of callbacks and iPaymu retries on failure,
 * so genuine traffic never approaches this. It bounds floods of
 * validly-signed callbacks hitting the DB (replay guard is idempotent,
 * but each replay still costs a transaction).
 */
export const webhookRateLimiter = createRateLimiter({
  limit: 60,
  windowMs: 60_000,
});

/** Subscription creation: 10 req/min per authenticated user. */
export const subscriptionCreateRateLimiter = createRateLimiter({
  limit: 10,
  windowMs: 60_000,
});

/** Authenticated write APIs (bookmark/history/push): 60/min per user. */
export const userWriteRateLimiter = createRateLimiter({ limit: 60, windowMs: 60_000 });
export const NO_STORE = { "Cache-Control": "private, no-store" } as const;
