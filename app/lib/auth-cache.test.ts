import { beforeEach, describe, expect, it } from "vitest";
import {
  AUTH_USER_CACHE_TTL_MS,
  authUserIdCache,
  createUserIdCache,
} from "./auth-cache";

describe("createUserIdCache", () => {
  let now: number;
  const nowFn = () => now;

  beforeEach(() => {
    now = 1_000_000;
  });

  it("returns a cached db id within the TTL without re-resolving", () => {
    const cache = createUserIdCache(60_000, nowFn);
    cache.set("clerk-1", "db-1");
    expect(cache.get("clerk-1")).toBe("db-1");
    now += 59_999;
    expect(cache.get("clerk-1")).toBe("db-1");
  });

  it("expires entries once the TTL has passed", () => {
    const cache = createUserIdCache(60_000, nowFn);
    cache.set("clerk-1", "db-1");
    now += 60_000;
    expect(cache.get("clerk-1")).toBeNull();
    // Expired entries are evicted, so a later set starts fresh.
    cache.set("clerk-1", "db-2");
    expect(cache.get("clerk-1")).toBe("db-2");
  });

  it("isolates keys: one user's id never leaks to another user", () => {
    const cache = createUserIdCache(60_000, nowFn);
    cache.set("clerk-1", "db-1");
    cache.set("clerk-2", "db-2");
    expect(cache.get("clerk-1")).toBe("db-1");
    expect(cache.get("clerk-2")).toBe("db-2");
    expect(cache.get("clerk-3")).toBeNull();
  });

  it("does not cache empty keys or empty values (failures/guests stay uncached)", () => {
    const cache = createUserIdCache(60_000, nowFn);
    cache.set("", "db-1");
    cache.set("clerk-1", "");
    expect(cache.get("")).toBeNull();
    expect(cache.get("clerk-1")).toBeNull();
  });

  it("overwriting an entry refreshes its TTL and value", () => {
    const cache = createUserIdCache(60_000, nowFn);
    cache.set("clerk-1", "db-1");
    now += 50_000;
    cache.set("clerk-1", "db-1b");
    now += 50_000;
    expect(cache.get("clerk-1")).toBe("db-1b");
  });

  it("clear() drops every entry", () => {
    const cache = createUserIdCache(60_000, nowFn);
    cache.set("clerk-1", "db-1");
    cache.clear();
    expect(cache.get("clerk-1")).toBeNull();
  });

  it("a failed lookup (never set) stays a miss so the caller retries upstream", () => {
    const cache = createUserIdCache(60_000, nowFn);
    expect(cache.get("clerk-missing")).toBeNull();
    expect(cache.get("clerk-missing")).toBeNull();
  });
});

describe("authUserIdCache (module singleton)", () => {
  it("uses the documented 60s TTL", () => {
    expect(AUTH_USER_CACHE_TTL_MS).toBe(60_000);
    expect(authUserIdCache).toBeDefined();
    expect(typeof authUserIdCache.get).toBe("function");
    expect(typeof authUserIdCache.set).toBe("function");
  });
});
