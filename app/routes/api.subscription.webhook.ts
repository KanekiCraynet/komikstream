import type { Route } from "./+types/api.subscription.webhook";
import { verifyIpaymuSignature } from "~/lib/ipaymu.server";
import { prisma } from "~/lib/db.server";
import {
  getClientIp,
  rateLimitExceededResponse,
  webhookRateLimiter,
} from "~/lib/rate-limit.server";
import {
  activateSubscription,
  enterGracePeriod,
  expireSubscription,
} from "~/lib/subscription.server";
import { methodNotAllowed, requireMethod } from "~/lib/method-not-allowed";

export async function action({ request }: Route.ActionArgs) {
  const methodError = requireMethod(request, "POST");
  if (methodError) return methodError;

  const raw = await request.text();
  if (raw.length > 100_000) return new Response("Payload too large", { status: 413 });
  const signature = request.headers.get("signature") ?? "";
  const va = process.env.IPAYMU_VA ?? "";
  const apiKey = process.env.IPAYMU_API_KEY ?? "";

  if (!va || !apiKey) return Response.json({ ok: true, disabled: true });
  if (!verifyIpaymuSignature(raw, signature, va, apiKey)) {
    return new Response("Signature invalid", { status: 401 });
  }

  // Rate limit AFTER signature verification, deliberately: limiting
  // before it would let anyone forge unsigned requests to exhaust the
  // per-IP bucket and block iPaymu's genuine retries (a DoS on payment
  // activation). Signature verification is a cheap HMAC, so checking
  // it first costs ~nothing. Only authenticated iPaymu traffic reaches
  // this bucket, which bounds floods of validly-signed replays hitting
  // the DB. Limit is loose (60/min/IP) vs iPaymu's sparse retries, and
  // a 429 makes iPaymu retry later — the callback is delayed, not lost.
  const rateLimit = webhookRateLimiter.check(getClientIp(request));
  if (!rateLimit.allowed) return rateLimitExceededResponse(rateLimit);

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  const trxId = String(body.trx_id ?? "");
  const referenceId = String(body.reference_id ?? "");
  const statusCode = String(body.status_code ?? body.status ?? "");
  if (!trxId || !referenceId || trxId.length > 128 || referenceId.length > 128) {
    return new Response("Missing fields", { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { id: referenceId },
    select: { id: true },
  });
  if (!user) return new Response("User not found", { status: 404 });

  if (statusCode === "1") {
    await activateSubscription(user.id, trxId);
  } else if (statusCode === "6") {
    try {
      await enterGracePeriod(user.id, trxId);
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "SUBSCRIPTION_OWNER_MISMATCH"
      ) {
        return new Response("Subscription owner mismatch", { status: 409 });
      }
      throw error;
    }
  } else if (["2", "3", "4", "5", "7", "8", "9"].includes(statusCode)) {
    await expireSubscription(trxId);
  } else {
    return new Response("Unknown payment status", { status: 400 });
  }

  return Response.json({ ok: true });
}

// GET/HEAD on a POST-only endpoint: 405 + Allow.
export async function loader() {
  return methodNotAllowed("POST");
}
