import { Webhook } from "svix";
import type { Route } from "./+types/api.webhooks.clerk";
import { prisma } from "~/lib/db.server";
import { clerkEnabled } from "~/lib/auth.server";
import { methodNotAllowed, requireMethod } from "~/lib/method-not-allowed";

export async function action({ request }: Route.ActionArgs) {
  const methodError = requireMethod(request, "POST");
  if (methodError) return methodError;
  if (!clerkEnabled) return Response.json({ ok: true });

  const secret = process.env.CLERK_WEBHOOK_SIGNING_SECRET;
  if (!secret) return new Response("Not configured", { status: 503 });

  const payload = await request.text();
  if (payload.length > 1_000_000) return new Response("Payload too large", { status: 413 });
  const svixId = request.headers.get("svix-id");
  const svixTimestamp = request.headers.get("svix-timestamp");
  const svixSignature = request.headers.get("svix-signature");
  if (!svixId || !svixTimestamp || !svixSignature) {
    return new Response("Missing Svix headers", { status: 400 });
  }

  const wh = new Webhook(secret);
  let evt: { type?: string; data?: { id?: string } };
  try {
    evt = wh.verify(payload, {
      "svix-id": svixId,
      "svix-timestamp": svixTimestamp,
      "svix-signature": svixSignature,
    }) as typeof evt;
  } catch {
    return new Response("Signature invalid", { status: 401 });
  }

  if (evt.type === "user.deleted" && evt.data?.id) {
    await prisma.user.deleteMany({ where: { clerkId: evt.data.id } });
  }

  return Response.json({ ok: true });
}

// GET/HEAD on a POST-only endpoint: 405 + Allow.
export async function loader() {
  return methodNotAllowed("POST");
}
