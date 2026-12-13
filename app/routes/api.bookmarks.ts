import type { Route } from "./+types/api.bookmarks";
import { prisma } from "~/lib/db.server";
import { getCurrentUserId } from "~/lib/auth.server";
import { requireSameOrigin } from "~/lib/csrf.server";
import { NO_STORE, rateLimitExceededResponse, userWriteRateLimiter } from "~/lib/rate-limit.server";
import { requireMethod } from "~/lib/method-not-allowed";

export async function loader(args: Route.LoaderArgs) {
  const userId = await getCurrentUserId(args);
  if (!userId) return Response.json({ items: [], total: 0 }, { headers: NO_STORE });

  const rawPage = Number(
    new URL(args.request.url).searchParams.get("page") ?? "1",
  );
  const page = Number.isInteger(rawPage) && rawPage > 0 ? Math.min(rawPage, 10_000) : 1;
  const limit = 20;
  const where = { userId, contentType: "komik" };
  const [items, total] = await Promise.all([
    prisma.bookmark.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.bookmark.count({ where }),
  ]);
  return Response.json({ items, total }, { headers: NO_STORE });
}

export async function action(args: Route.ActionArgs) {
  const methodError = requireMethod(args.request, "POST", "GET, HEAD, POST");
  if (methodError) return methodError;
  const originError = requireSameOrigin(args.request);
  if (originError) return originError;
  const userId = await getCurrentUserId(args);
  if (!userId) return Response.json({ bookmarked: false }, { status: 401, headers: NO_STORE });
  const rl = userWriteRateLimiter.check(`bookmark:${userId}`);
  if (!rl.allowed) return rateLimitExceededResponse(rl);

  const body = (await args.request.json().catch(() => null)) as {
    contentId?: unknown;
  } | null;
  if (typeof body?.contentId !== "string" || !body.contentId || body.contentId.length > 200) {
    return Response.json({ error: "INVALID_CONTENT_ID" }, { status: 400 });
  }
  const contentId = body.contentId;

  const existing = await prisma.bookmark.findUnique({
    where: {
      userId_contentId_contentType: { userId, contentId, contentType: "komik" },
    },
    select: { id: true },
  });
  if (existing) {
    await prisma.bookmark.delete({ where: { id: existing.id } });
    return { bookmarked: false };
  }
  await prisma.bookmark.create({
    data: { userId, contentId, contentType: "komik" },
  }).catch((e: { code?: string }) => { if (e.code !== "P2002") throw e; });
  return { bookmarked: true };
}
