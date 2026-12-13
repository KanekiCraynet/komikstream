import type { Route } from "./+types/api.push.unsubscribe";
import { getCurrentUserId } from "~/lib/auth.server";
import { unsubscribeUser } from "~/lib/push.server";
import { requireSameOrigin } from "~/lib/csrf.server";
import { rateLimitExceededResponse, userWriteRateLimiter } from "~/lib/rate-limit.server";
import { methodNotAllowed, requireMethod } from "~/lib/method-not-allowed";

export async function action(args: Route.ActionArgs) {
  const methodError = requireMethod(args.request, "POST");
  if (methodError) return methodError;
  const originError = requireSameOrigin(args.request);
  if (originError) return originError;
  const body = (await args.request.json().catch(() => null)) as {
    endpoint?: unknown;
  } | null;
  if (typeof body?.endpoint !== "string" || body.endpoint.length > 2048) {
    return Response.json({ error: "Missing endpoint" }, { status: 400 });
  }

  const userId = await getCurrentUserId(args);
  if (!userId) {
    return Response.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }
  const rl = userWriteRateLimiter.check(`push:${userId}`);
  if (!rl.allowed) return rateLimitExceededResponse(rl);
  await unsubscribeUser(userId, body.endpoint);
  return Response.json({ ok: true });
}

// GET/HEAD on a POST-only endpoint: 405 + Allow.
export async function loader() {
  return methodNotAllowed("POST");
}
