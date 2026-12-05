import { createClerkClient } from "@clerk/react-router/api.server";
import {
  clerkMiddleware,
  getAuth,
  rootAuthLoader,
} from "@clerk/react-router/server";
import { redirect, type LoaderFunctionArgs } from "react-router";
import { prisma } from "~/lib/db.server";
import { authUserIdCache } from "~/lib/auth-cache";

export { clerkMiddleware, getAuth, rootAuthLoader };

/**
 * Format check mirroring Clerk's own `isPublishableKey` (@clerk/shared):
 * `pk_live_`/`pk_test_` + base64(`<frontend-api>$`), where the frontend
 * API contains a "." and there is exactly one trailing "$".
 *
 * Why this gate exists: the Lighthouse CI workflow (and the CI build job)
 * set CLERK_PUBLISHABLE_KEY=pk_test_dummy. "dummy" does not decode to a
 * frontend API, so Clerk's `assertValidPublishableKey` — fatal — throws
 * "Publishable key not valid." on the first request that touches Clerk.
 * The server still started and listened on :3000, but every request to
 * `/` returned 500, so `curl --fail` in the workflow's "Wait for server
 * to be ready" step never succeeded and timed out after 60s. This
 * failure predates PR #48 (same pattern in the July 2026 runs).
 *
 * A malformed key therefore disables Clerk — the app's existing no-keys
 * mode, which still fails closed (requireCurrentUserId throws
 * AUTH_DISABLED) — instead of 500-ing every request. A warning is logged
 * at startup so a real misconfiguration is not silent.
 */
export function isValidPublishableKey(key: string | undefined): boolean {
  if (!key) return false;
  if (!key.startsWith("pk_live_") && !key.startsWith("pk_test_")) return false;
  const parts = key.split("_");
  if (parts.length !== 3 || !parts[2]) return false;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(parts[2])) return false;
  let decoded: string;
  try {
    decoded = Buffer.from(parts[2], "base64").toString("utf-8");
  } catch {
    return false;
  }
  if (!decoded.endsWith("$")) return false;
  const frontendApi = decoded.slice(0, -1);
  if (frontendApi.includes("$") || !frontendApi.includes(".")) return false;
  return true;
}

if (
  process.env.CLERK_PUBLISHABLE_KEY &&
  !isValidPublishableKey(process.env.CLERK_PUBLISHABLE_KEY)
) {
  console.warn(
    "[auth] CLERK_PUBLISHABLE_KEY is malformed — Clerk auth is disabled. " +
      "Check the key in the Clerk dashboard.",
  );
}

export const clerkEnabled = Boolean(
  process.env.CLERK_SECRET_KEY &&
    isValidPublishableKey(process.env.CLERK_PUBLISHABLE_KEY),
);

type AuthArgs = Parameters<typeof getAuth>[0];

export async function requireAuth(args: LoaderFunctionArgs) {
  const auth = await getAuth(args as AuthArgs);
  if (!auth.userId) throw redirect("/sign-in");
  return auth;
}

/** Clerk userId -> local DB user id (upsert, refresh lastSeenAt). Null when guest/disabled.
 *
 * Short in-process cache (60s, see `auth-cache.ts`): within the TTL a
 * repeat request returns the cached DB id with NO Clerk API call and
 * NO upsert. Trade-off: `lastSeenAt` (and an email change) is not
 * refreshed until the entry expires — acceptable for a "last seen"
 * timestamp, and the window is only 60s. Failures are never cached,
 * so a transient Clerk/DB error retries upstream on the next request.
 */
export async function getCurrentUserId(args: AuthArgs): Promise<string | null> {
  if (!clerkEnabled) return null;
  const auth = await getAuth(args).catch(() => null);
  if (!auth?.userId) return null;

  const cached = authUserIdCache.get(auth.userId);
  if (cached) return cached;

  let email = `${auth.userId}@clerk.local`;
  try {
    const clerk = createClerkClient({
      secretKey: process.env.CLERK_SECRET_KEY,
    });
    const user = await clerk.users.getUser(auth.userId);
    email = user.emailAddresses[0]?.emailAddress ?? email;
  } catch {
    // keep fallback email
  }

  const dbUser = await prisma.user.upsert({
    where: { clerkId: auth.userId },
    update: { email, lastSeenAt: new Date() },
    create: { clerkId: auth.userId, email },
    select: { id: true },
  });
  // Cache only after a successful upsert — never cache failures/null.
  authUserIdCache.set(auth.userId, dbUser.id);
  return dbUser.id;
}

export async function requireCurrentUserId(args: AuthArgs): Promise<string> {
  const id = await getCurrentUserId(args);
  if (!id) throw new Error(clerkEnabled ? "UNAUTHORIZED" : "AUTH_DISABLED");
  return id;
}

/**
 * Delete a user from Clerk (Backend API). Throws on any failure so callers
 * never mistake a failed Clerk deletion for a completed account deletion.
 * No-op is NOT implied: callers must decide what to do when Clerk is
 * disabled or the user has no Clerk account.
 */
export async function deleteClerkUser(clerkId: string): Promise<void> {
  const clerk = createClerkClient({
    secretKey: process.env.CLERK_SECRET_KEY,
  });
  await clerk.users.deleteUser(clerkId);
}
