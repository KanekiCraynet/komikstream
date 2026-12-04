/**
 * In-process cache: Clerk userId -> local DB user id.
 *
 * Pure module — no Clerk, Prisma, or network imports — so it can be
 * unit-tested in isolation. `auth.server.ts` uses the singleton below;
 * tests use `createUserIdCache()` with a fake clock.
 *
 * Rules enforced here:
 * - Keyed by Clerk userId, so one user's id can never leak to another.
 * - Only successful resolutions are stored (callers set after a
 *   successful upsert). Empty keys/values are refused: failures and
 *   guests/null are never cached, so a failed lookup retries upstream.
 * - Entries expire lazily on read after `ttlMs`.
 * - Bounded size: when full, expired entries are swept first, then the
 *   oldest entry is evicted. This is a per-process cache only.
 */

/** Short TTL on purpose: 60s bounds staleness (see auth.server.ts). */
export const AUTH_USER_CACHE_TTL_MS = 60_000;

const MAX_ENTRIES = 10_000;

export interface UserIdCache {
  get(clerkId: string): string | null;
  set(clerkId: string, dbUserId: string): void;
  clear(): void;
}

export function createUserIdCache(
  ttlMs: number = AUTH_USER_CACHE_TTL_MS,
  now: () => number = Date.now,
): UserIdCache {
  const entries = new Map<string, { dbUserId: string; expiresAt: number }>();

  return {
    get(clerkId: string): string | null {
      if (!clerkId) return null;
      const entry = entries.get(clerkId);
      if (!entry) return null;
      if (now() >= entry.expiresAt) {
        entries.delete(clerkId);
        return null;
      }
      return entry.dbUserId;
    },

    set(clerkId: string, dbUserId: string): void {
      // Never cache failures/guests: only real (clerkId, db id) pairs.
      if (!clerkId || !dbUserId) return;
      if (entries.size >= MAX_ENTRIES && !entries.has(clerkId)) {
        for (const [key, entry] of entries) {
          if (now() >= entry.expiresAt) entries.delete(key);
        }
        if (entries.size >= MAX_ENTRIES) {
          // Map preserves insertion order: evict the oldest entry.
          const oldest = entries.keys().next().value;
          if (oldest !== undefined) entries.delete(oldest);
        }
      }
      entries.set(clerkId, { dbUserId, expiresAt: now() + ttlMs });
    },

    clear(): void {
      entries.clear();
    },
  };
}

/** Process-wide singleton used by `getCurrentUserId`. */
export const authUserIdCache = createUserIdCache();
