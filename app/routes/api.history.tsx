import { data } from "react-router";
import type { Route } from "./+types/api.history";
import { prisma } from "~/lib/db.server";
import { getCurrentUserId } from "~/lib/auth.server";
import { requireSameOrigin } from "~/lib/csrf.server";
import { rateLimitExceededResponse, userWriteRateLimiter } from "~/lib/rate-limit.server";
import { methodNotAllowed, requireMethod } from "~/lib/method-not-allowed";

export async function action(args: Route.ActionArgs) {
  const { request } = args;
  const methodError = requireMethod(request, "POST");
  if (methodError) return methodError;
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const userId = await getCurrentUserId(args);
  if (!userId) return data({ ok: false }, { status: 401 });
  const rl = userWriteRateLimiter.check(`history:${userId}`);
  if (!rl.allowed) return rateLimitExceededResponse(rl);

  const body = await request.json().catch(() => null);
  const contentId = body && typeof body === "object" && "contentId" in body
    ? body.contentId
    : null;
  const lastPage = body && typeof body === "object" && "lastPage" in body
    ? body.lastPage
    : null;
  if (
    typeof contentId !== "string" ||
    contentId.length === 0 || contentId.length > 200 ||
    !Number.isSafeInteger(lastPage) ||
    lastPage < 0 || lastPage > 10_000
  ) {
    return data({ ok: false }, { status: 400 });
  }

  await prisma.history.upsert({
    where: {
      userId_contentId_contentType: {
        userId,
        contentId,
        contentType: "komik",
      },
    },
    create: { userId, contentId, contentType: "komik", lastPage },
    update: { lastPage },
  });

  return { ok: true };
}

// GET/HEAD on a POST-only endpoint: 405 + Allow.
export async function loader() {
  return methodNotAllowed("POST");
}
