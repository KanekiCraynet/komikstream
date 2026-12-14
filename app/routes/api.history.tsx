import { data } from "react-router";
import type { Route } from "./+types/api.history";
import { prisma } from "~/lib/db.server";
import { getCurrentUserId } from "~/lib/auth.server";
import { requireSameOrigin } from "~/lib/csrf.server";
import { rateLimitExceededResponse, userWriteRateLimiter } from "~/lib/rate-limit.server";
import { requireMethod } from "~/lib/method-not-allowed";
import { canonicalChapterKey } from "~/lib/chapter-label";
import { canonicalHistoryId, enrichHistory } from "~/lib/history.server";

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

  // Store under the canonical chapter slug; drop variant rows for the
  // same chapter so history never duplicates one chapter twice.
  const canonicalId = await canonicalHistoryId(contentId);
  const variants = (await prisma.history.findMany({
    where: { userId, contentType: "komik" }, select: { contentId: true },
  })).map((r) => r.contentId)
    .filter((id) => id !== canonicalId && canonicalChapterKey(id) === canonicalChapterKey(canonicalId));
  if (variants.length)
    await prisma.history.deleteMany({ where: { userId, contentType: "komik", contentId: { in: variants } } });
  await prisma.history.upsert({
    where: {
      userId_contentId_contentType: {
        userId,
        contentId: canonicalId,
        contentType: "komik",
      },
    },
    create: { userId, contentId: canonicalId, contentType: "komik", lastPage },
    update: { lastPage },
  });

  return { ok: true };
}

/** Continue-reading sync read: newest 20 auth history rows enriched
 *  with title/detail/total (backfilled for variant/missing chapter
 *  rows), deduped by canonical chapter, or guest marker. */
export async function loader(args: Route.LoaderArgs) {
  // Guest canonical-title lookup: ?ids=chapterId,... resolves public
  // catalog title/detail/total from DB (no user data involved).
  const idsParam = new URL(args.request.url).searchParams.get("ids");
  if (idsParam !== null) {
    const ids = [...new Set(idsParam.split(",").map((id) => id.trim())
      .filter((id) => id.length > 0 && id.length <= 200 && /^[\w.-]+$/.test(id)))].slice(0, 100);
    const enriched = await enrichHistory(ids);
    return data({ items: ids.map((id) => {
      const e = enriched.get(id);
      return { chapterId: id, title: e?.title, detailHref: e?.detailHref, totalPages: e?.totalPages, isLatestChapter: e?.isLatestChapter, cover: e?.cover };
    }) }, { headers: { "Cache-Control": "private, no-store" } });
  }
  const userId = await getCurrentUserId(args);
  if (!userId) return data({ authenticated: false, items: [] },
    { headers: { "Cache-Control": "private, no-store" } });
  const rows = await prisma.history.findMany({
    where: { userId, contentType: "komik" },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: 60,
    select: { contentId: true, lastPage: true, updatedAt: true },
  });
  const seen = new Set<string>();
  const items = rows.filter((h) => {
    const key = canonicalChapterKey(h.contentId);
    if (seen.has(key)) return false;
    seen.add(key); return true;
  }).slice(0, 20);
  const enriched = await enrichHistory(items.map((h) => h.contentId));
  return data({ authenticated: true, items: items.map((h) => {
    const e = enriched.get(h.contentId);
    return { chapterId: e?.chapterId ?? h.contentId, page: h.lastPage,
      updatedAt: h.updatedAt.toISOString(), title: e?.title,
      detailHref: e?.detailHref, totalPages: e?.totalPages, isLatestChapter: e?.isLatestChapter, cover: e?.cover };
  }) }, { headers: { "Cache-Control": "private, no-store" } });
}
