// Vercel Cron: GET /api/cron/sync — daily catalog sync batch.
// Protected by CRON_SECRET (Vercel sends it as Bearer automatically when
// the env var exists). Without CRON_SECRET the route stays closed.
import { timingSafeEqual } from "node:crypto";
import { prisma } from "~/lib/db.server";
import { syncCatalog, type SyncDb } from "~/lib/sync.server";
import { methodNotAllowed } from "~/lib/method-not-allowed";

export async function loader({ request }: { request: Request }) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "CRON_SECRET not configured" }, { status: 503 });
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    return Response.json({ error: "unauthorized" }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const rawLimit = Number(params.get("limit") ?? 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 50) : 10;
  // Targeted resync: ?slug=<db-slug> syncs exactly that title. Previously
  // the param was silently ignored and the stalest title synced instead.
  const rawSlug = params.get("slug")?.trim().toLowerCase();
  if (rawSlug !== undefined && !/^[a-z0-9][a-z0-9-]*$/.test(rawSlug))
    return Response.json({ error: "invalid slug" }, { status: 400 });
  const result = await syncCatalog(prisma as unknown as SyncDb, { limit, slug: rawSlug });
  if (rawSlug && result.scanned === 0)
    return Response.json({ error: "slug not found", slug: rawSlug, ...result }, { status: 404 });
  return Response.json(rawSlug ? { slug: rawSlug, ...result } : result, {
    headers: { "Cache-Control": "private, no-store" },
  });
}

// Wrong method (POST/PUT/…): 405 + Allow instead of React Router's default.
export async function action() {
  return methodNotAllowed("GET, HEAD");
}
