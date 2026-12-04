import { beforeEach, describe, expect, it } from "vitest";
import {
  createRateLimiter,
  getClientIp,
  rateLimitExceededResponse,
  subscriptionCreateRateLimiter,
  webhookRateLimiter,
} from "./rate-limit.server";

describe("createRateLimiter (fixed window)", () => {
  let now: number;
  const nowFn = () => now;

  beforeEach(() => {
    now = 1_000_000;
  });

  it("allows requests up to the limit, then denies the next one", () => {
    const limiter = createRateLimiter({ limit: 3, windowMs: 60_000 }, nowFn);
    expect(limiter.check("ip-1").allowed).toBe(true);
    expect(limiter.check("ip-1").allowed).toBe(true);
    const third = limiter.check("ip-1");
    expect(third.allowed).toBe(true);
    expect(third.remaining).toBe(0);
    const fourth = limiter.check("ip-1");
    expect(fourth.allowed).toBe(false);
    expect(fourth.remaining).toBe(0);
    expect(fourth.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("opens a fresh window once the window has elapsed", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000 }, nowFn);
    limiter.check("ip-1");
    limiter.check("ip-1");
    expect(limiter.check("ip-1").allowed).toBe(false);
    now += 60_000;
    const after = limiter.check("ip-1");
    expect(after.allowed).toBe(true);
    expect(after.remaining).toBe(1);
  });

  it("isolates keys: one key exhausting its budget does not affect another", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 }, nowFn);
    expect(limiter.check("ip-1").allowed).toBe(true);
    expect(limiter.check("ip-1").allowed).toBe(false);
    expect(limiter.check("ip-2").allowed).toBe(true);
    expect(limiter.check("user-a").allowed).toBe(true);
  });

  it("clear() resets all budgets (test/support use)", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 }, nowFn);
    limiter.check("ip-1");
    expect(limiter.check("ip-1").allowed).toBe(false);
    limiter.clear();
    expect(limiter.check("ip-1").allowed).toBe(true);
  });

  it("retryAfterSeconds counts down toward the window reset", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 }, nowFn);
    limiter.check("ip-1");
    const denied = limiter.check("ip-1");
    expect(denied.retryAfterSeconds).toBe(60);
    now += 30_000;
    expect(limiter.check("ip-1").retryAfterSeconds).toBe(30);
  });
});

describe("getClientIp", () => {
  it("prefers Netlify's client-connection-ip header when present", () => {
    const req = new Request("https://komikstream.test/api/x", {
      headers: {
        "x-nf-client-connection-ip": "203.0.113.1",
        "x-forwarded-for": "198.51.100.2, 203.0.113.1",
      },
    });
    expect(getClientIp(req)).toBe("203.0.113.1");
  });

  it("falls back to the first x-forwarded-for entry", () => {
    const req = new Request("https://komikstream.test/api/x", {
      headers: { "x-forwarded-for": "198.51.100.2, 203.0.113.1" },
    });
    expect(getClientIp(req)).toBe("198.51.100.2");
  });

  it("returns 'unknown' when no IP header is present", () => {
    expect(getClientIp(new Request("https://komikstream.test/api/x"))).toBe(
      "unknown",
    );
  });
});

describe("rateLimitExceededResponse", () => {
  it("returns 429 with a Retry-After header", () => {
    const res = rateLimitExceededResponse({
      allowed: false,
      remaining: 0,
      resetAt: 1_060_000,
      retryAfterSeconds: 60,
    });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
  });
});

describe("shared limiter singletons", () => {
  it("webhook limiter allows a burst well under 60/min per IP", () => {
    webhookRateLimiter.clear();
    for (let i = 0; i < 10; i++) {
      expect(webhookRateLimiter.check("test-ip").allowed).toBe(true);
    }
  });

  it("subscription-create limiter allows a burst well under 10/min per user", () => {
    subscriptionCreateRateLimiter.clear();
    for (let i = 0; i < 3; i++) {
      expect(
        subscriptionCreateRateLimiter.check("user:test").allowed,
      ).toBe(true);
    }
  });
});
