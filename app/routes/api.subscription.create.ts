import type { Route } from "./+types/api.subscription.create";
import { requireCurrentUserId } from "~/lib/auth.server";
import { createRedirectPayment, paymentEnabled } from "~/lib/ipaymu.server";
import { requireSameOrigin } from "~/lib/csrf.server";
import {
  rateLimitExceededResponse,
  subscriptionCreateRateLimiter,
} from "~/lib/rate-limit.server";

export async function action(args: Route.ActionArgs) {
  if (args.request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }
  const originError = requireSameOrigin(args.request);
  if (originError) return originError;
  if (!paymentEnabled) {
    return Response.json({ error: "PAYMENT_DISABLED" }, { status: 503 });
  }

  try {
    const userId = await requireCurrentUserId(args);
    // Rate limit AFTER the user is known, keyed per user (not per IP):
    // users behind one NAT/CGNAT must not share a budget, and the
    // userId is unforgeable here (it comes from the Clerk session).
    // 10/min is far above legitimate use (one payment = one call).
    const rateLimit = subscriptionCreateRateLimiter.check(`user:${userId}`);
    if (!rateLimit.allowed) return rateLimitExceededResponse(rateLimit);
    const payment = await createRedirectPayment({
      product: ["KuroManga Premium Monthly"],
      qty: [1],
      price: [29000],
      referenceId: userId,
    });
    return Response.json({ url: payment.Url, sessionId: payment.SessionID });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "SUBSCRIPTION_CREATE_FAILED";
    const status =
      message === "UNAUTHORIZED" || message === "AUTH_DISABLED" ? 401 : 502;
    return Response.json(
      { error: status === 401 ? message : "SUBSCRIPTION_CREATE_FAILED" },
      { status },
    );
  }
}
