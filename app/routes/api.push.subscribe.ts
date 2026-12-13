import type { Route } from "./+types/api.push.subscribe";
import { getCurrentUserId } from "~/lib/auth.server";
import { subscribeUser } from "~/lib/push.server";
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
    keys?: { p256dh?: unknown; auth?: unknown };
  } | null;
  const { endpoint, keys } = body ?? {};
  if (
    typeof endpoint !== "string" || endpoint.length > 2048 ||
    !endpoint.startsWith("https://") ||
    !keys ||
    typeof keys.p256dh !== "string" || keys.p256dh.length > 512 ||
    typeof keys.auth !== "string" || keys.auth.length > 512
  ) {
    return Response.json(
      { error: "Missing endpoint, keys.p256dh, or keys.auth" },
      { status: 400 },
    );
  }

  const userId = await getCurrentUserId(args);
  if (!userId) {
    return Response.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }
  const rl = userWriteRateLimiter.check(`push:${userId}`);
  if (!rl.allowed) return rateLimitExceededResponse(rl);
  try {
    await subscribeUser(userId, endpoint, keys.p256dh, keys.auth);
  } catch (error) {
    if (error instanceof Error && error.message === "PUSH_ENDPOINT_OWNERSHIP_CONFLICT") {
      return Response.json({ error: error.message }, { status: 409 });
    }
    throw error;
  }
  return Response.json({ ok: true });
}

// GET/HEAD on a POST-only endpoint: 405 + Allow.
export async function loader() {
  return methodNotAllowed("POST");
}
