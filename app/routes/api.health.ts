import { prisma } from "~/lib/db.server";

export async function loader() {
  const health = {
    status: "healthy" as "healthy" | "unhealthy",
    checks: { database: "connected" as "connected" | "disconnected" },
  };

  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    health.status = "unhealthy";
    health.checks.database = "disconnected";
  }

  return Response.json(health, {
    status: health.status === "healthy" ? 200 : 503,
    headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
  });
}
