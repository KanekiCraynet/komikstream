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

export const clerkEnabled = Boolean(
  process.env.CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY,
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
