import { prisma } from "~/lib/db.server";

export async function loader() {
  let ok = true;
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (error) {
    ok = false;
    console.error("health: database check failed", error instanceof Error ? error.message.slice(0, 200) : "unknown");
  }
  return Response.json(
    { status: ok ? "healthy" : "unhealthy", checks: { database: ok ? "connected" : "disconnected" } },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
