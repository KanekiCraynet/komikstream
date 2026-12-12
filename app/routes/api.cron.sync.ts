// Vercel Cron: GET /api/cron/sync — daily catalog sync batch.
// Protected by CRON_SECRET (Vercel sends it as Bearer automatically when
// the env var exists). Without CRON_SECRET the route stays closed.
import { timingSafeEqual } from "node:crypto";
import { prisma } from "~/lib/db.server";
import { syncCatalog, type SyncDb } from "~/lib/sync.server";

export async function loader({ request }: { request: Request }) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "CRON_SECRET not configured" }, { status: 503 });
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    return Response.json({ error: "unauthorized" }, { status: 401 });
  const rawLimit = Number(new URL(request.url).searchParams.get("limit") ?? 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 50) : 10;
  const result = await syncCatalog(prisma as unknown as SyncDb, { limit });
  return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
}
