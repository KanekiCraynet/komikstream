import { prisma } from "~/lib/db.server";

export async function loader() {
  const health = {
    status: "healthy" as "healthy" | "unhealthy",
    checks: { database: "connected" as "connected" | "disconnected" },
  };

  let errorCode: string | undefined;
  try {
    await prisma.$queryRaw`SELECT 1`;
    const komikCount = await prisma.komik.count();
    (health.checks as Record<string, unknown>).komikCount = komikCount;
  } catch (error) {
    health.status = "unhealthy";
    health.checks.database = "disconnected";
    const code = (error as { code?: unknown })?.code;
    errorCode = typeof code === "string" ? code : error?.constructor?.name;
    const meta = (error as { meta?: { message?: unknown } })?.meta;
    if (typeof meta?.message === "string") errorCode += ": " + meta.message.slice(0, 200);
    else if (error instanceof Error) errorCode += ": " + error.message.replace(/postgres[^\s]*/gi, "[redacted]").slice(0, 300);
    console.error("health: database check failed", errorCode);
  }

  return Response.json(errorCode ? { ...health, errorCode } : health, {
    status: health.status === "healthy" ? 200 : 503,
    headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
  });
}
