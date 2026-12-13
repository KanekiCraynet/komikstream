import { data } from "react-router";
import type { Route } from "./+types/api.history";
import { prisma } from "~/lib/db.server";
import { getCurrentUserId } from "~/lib/auth.server";
import { requireSameOrigin } from "~/lib/csrf.server";
import { rateLimitExceededResponse, userWriteRateLimiter } from "~/lib/rate-limit.server";
import { requireMethod } from "~/lib/method-not-allowed";

export async function action(args: Route.ActionArgs) {
  const { request } = args;
  const methodError = requireMethod(request, "POST");
  if (methodError) return methodError;
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const userId = await getCurrentUserId(args);
  if (!userId) return data({ ok: false }, { status: 401 });
  const rl = userWriteRateLimiter.check(`history:${userId}`);
  if (!rl.allowed) return rateLimitExceededResponse(rl);

  const body = await request.json().catch(() => null);
  const contentId = body && typeof body === "object" && "contentId" in body
    ? body.contentId
    : null;
  const lastPage = body && typeof body === "object" && "lastPage" in body
    ? body.lastPage
    : null;
  if (
    typeof contentId !== "string" ||
    contentId.length === 0 || contentId.length > 200 ||
    !Number.isSafeInteger(lastPage) ||
    lastPage < 0 || lastPage > 10_000
  ) {
    return data({ ok: false }, { status: 400 });
  }

  await prisma.history.upsert({
    where: {
      userId_contentId_contentType: {
        userId,
        contentId,
        contentType: "komik",
      },
    },
    create: { userId, contentId, contentType: "komik", lastPage },
    update: { lastPage },
  });

  return { ok: true };
}

/** Continue-reading sync read: newest 20 auth history rows enriched
 *  with title/detail/total, or {authenticated:false} for guests. */
export async function loader(args: Route.LoaderArgs) {
  const userId = await getCurrentUserId(args);
  if (!userId) return data({ authenticated: false, items: [] },
    { headers: { "Cache-Control": "private, no-store" } });
  const items = await prisma.history.findMany({
    where: { userId, contentType: "komik" },
    orderBy: { updatedAt: "desc" }, take: 20,
    select: { contentId: true, lastPage: true, updatedAt: true },
  });
  const chapters = items.length ? await prisma.komikChapter.findMany({
    where: { chapterId: { in: items.map((h) => h.contentId) } },
    select: { chapterId: true, images: true, komik: { select: { slug: true, title: true } } },
  }) : [];
  const byChapter = new Map(chapters.map((c) => [c.chapterId, c]));
  return data({ authenticated: true, items: items.map((h) => {
    const c = byChapter.get(h.contentId);
    return { chapterId: h.contentId, page: h.lastPage,
      updatedAt: h.updatedAt.toISOString(), title: c?.komik.title,
      detailHref: c ? `/manga/${c.komik.slug}` : undefined,
      totalPages: Array.isArray(c?.images) && c.images.length ? c.images.length : undefined };
  }) }, { headers: { "Cache-Control": "private, no-store" } });
}
