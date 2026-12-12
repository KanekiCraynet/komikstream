// Vercel Cron: GET /api/cron/sync — daily catalog sync batch.
// Protected by CRON_SECRET (Vercel sends it as Bearer automatically when
// the env var exists). Without CRON_SECRET the route stays closed.
import { prisma } from "~/lib/db.server";
import { syncCatalog, type SyncDb } from "~/lib/sync.server";

export async function loader({ request }: { request: Request }) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "CRON_SECRET not configured" }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${secret}`)
    return Response.json({ error: "unauthorized" }, { status: 401 });
  const limit = Number(new URL(request.url).searchParams.get("limit") ?? 10);
  const result = await syncCatalog(prisma as unknown as SyncDb, { limit });
  return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
}
