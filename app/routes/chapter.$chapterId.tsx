import { data, redirect } from "react-router";
import type { Route } from "./+types/chapter.$chapterId";
import { publicCacheHeaders } from "~/lib/cache-headers";
import MangaReader from "~/components/MangaReader";
import { prisma } from "~/lib/db.server";
import { getCurrentUserId } from "~/lib/auth.server";
import { fetchChapterAnywhere, imagesStale, parseImages } from "~/lib/manga.server";
import { getSubscriptionStatus } from "~/lib/subscription.server";
import { createRateLimiter, getClientIp } from "~/lib/rate-limit.server";
import { latestChapterMeta, metadataChapters } from "~/lib/manga-types";
import { assignChapterNumbers, canonicalChapterKey, canonicalLatestChapterId, chapterLabel, isCanonicalChapterId, isUuidChapterId } from "~/lib/chapter-label";
import { enrichHistory } from "~/lib/history.server";
import { displayTitle } from "~/lib/title";
import { seoMeta, breadcrumbJsonLd } from "~/lib/seo";
import { dedupeChapters } from "~/lib/catalog";

/** Prev/next in reading order from the metadata chapter list (newest-first,
 *  so the next chapter to read sits one index lower). */
function neighbours(chapters: unknown, genres: unknown, chapterId: string) {
  const list = assignChapterNumbers(dedupeChapters(metadataChapters(chapters, genres)))
    .sort((a, b) => b.number - a.number);
  const i = list.findIndex((c) => c.slug === chapterId);
  if (i < 0) return { prevChapter: null, nextChapter: null, chapterLabelText: chapterLabel(chapterId) };
  const prev = list[i + 1]?.slug ?? null;
  const next = list[i - 1]?.slug ?? null;
  return {
    prevChapter: prev === chapterId ? null : prev,
    nextChapter: next === chapterId ? null : next,
    chapterLabelText: chapterLabel([list[i].title, list[i].slug], list[i].number),
  };
}

const sankaLimiter = createRateLimiter({ limit: 20, windowMs: 60_000 });
const sankaIpLimiter = createRateLimiter({ limit: 60, windowMs: 60_000 });
const sankaAllowed = (args: Route.LoaderArgs) =>
  sankaIpLimiter.check(getClientIp(args.request)).allowed &&
  sankaLimiter.check(`${getClientIp(args.request)}:${args.params.chapterId}`).allowed;

export async function loader(args: Route.LoaderArgs) {
  // Legacy UUID chapterId (old scrape placeholder, no Sanka slug): resolve
  // to the title's latest canonical chapter, else 404. Never render the
  // UUID row itself (200 + empty reader) and never fetch Sanka with a UUID.
  if (isUuidChapterId(args.params.chapterId)) {
    const row = await prisma.komikChapter.findUnique({
      where: { chapterId: args.params.chapterId },
      include: { komik: { select: { id: true, chapters: true, genres: true } } },
    });
    if (!row) throw new Response("Not found", { status: 404 });
    let target = latestChapterMeta(row.komik.chapters, row.komik.genres)?.slug;
    if (!target) {
      const rows = await prisma.komikChapter.findMany({
        where: { komikId: row.komik.id }, select: { chapterId: true },
      });
      target = canonicalLatestChapterId(rows.map((r) => r.chapterId));
    }
    if (!target) throw new Response("Not found", { status: 404 });
    throw redirect(`/${encodeURIComponent(target)}`, 301);
  }
  if (!isCanonicalChapterId(args.params.chapterId))
    throw new Response("Not found", { status: 404 });
  // Slug variant (case/prefix/leading zeros) of a stored chapter:
  // 301 to the exact stored slug so one chapter has one URL/history.
  const exact = await prisma.komikChapter.findUnique({
    where: { chapterId: args.params.chapterId }, select: { chapterId: true },
  });
  if (!exact) {
    const resolved = (await enrichHistory([args.params.chapterId])).get(args.params.chapterId);
    if (resolved && resolved.chapterId !== args.params.chapterId
      && canonicalChapterKey(resolved.chapterId) === canonicalChapterKey(args.params.chapterId))
      throw redirect(`/${encodeURIComponent(resolved.chapterId)}`, 301);
  }
  const chapter = await prisma.komikChapter.findUnique({
    where: { chapterId: args.params.chapterId },
    include: { komik: { select: { slug: true, title: true, chapters: true, genres: true } } },
  });
  if (!chapter) {
    // Metadata-only chapter (no DB row yet): try Sanka directly before 404.
    // bacakomik first: clean single-host /media/ pages, no ad gif
    // (komikindo prepends a blogger gambling banner, verified live).
    // Empty-images success must not block the second source.
    const mangaSlugGuess = args.params.chapterId.replace(/-chapter-.*$/i, "");
    const remote = !sankaAllowed(args) ? null :
      await fetchChapterAnywhere(args.params.chapterId, mangaSlugGuess);
    if (!remote?.images.length) throw new Response("Not found", { status: 404 });
    const mangaSlug = args.params.chapterId.replace(/-chapter-.*$/i, "");
    const komik = await prisma.komik.findUnique({
      where: { slug: mangaSlug },
      select: { slug: true, title: true, chapters: true, genres: true },
    });
    return {
      chapterId: args.params.chapterId,
      images: remote.images,
      tier: "free" as const,
      initialPage: null,
      authenticated: false,
      mangaTitle: displayTitle(komik?.title) || null,
      detailHref: komik ? `/manga/${komik.slug}` : null,
      ...neighbours(komik?.chapters, komik?.genres, args.params.chapterId),
    };
  }

  let authenticated = false;
  let tier: "free" | "premium" = "free";
  let initialPage: number | null = null;

  const userId = await getCurrentUserId(args);
  if (userId) {
    authenticated = true;
    const [sub, history] = await Promise.all([
      getSubscriptionStatus(userId),
      prisma.history.findUnique({
        where: {
          userId_contentId_contentType: {
            userId,
            contentId: chapter.chapterId,
            contentType: "komik",
          },
        },
        select: { lastPage: true },
      }),
    ]);
    tier = sub.tier;
    initialPage = history?.lastPage ?? null;
  }

  let images = parseImages(chapter.images);
  // Fetch when empty, or refresh when stale: signed media URLs expire
  // (Lookism 638), so cached images >7 days old are refetched on view.
  // On refetch failure the stale copy is still served.
  if ((!images.length || imagesStale(chapter.imagesFetchedAt)) && sankaAllowed(args)) {
    const fresh = (await fetchChapterAnywhere(chapter.chapterId, chapter.komik.slug))?.images ?? [];
    if (fresh.length) {
      images = fresh;
      await prisma.komikChapter
        .update({ where: { id: chapter.id }, data: { images, imagesFetchedAt: new Date() } })
        .catch(() => undefined);
    }
  }
  let nav = neighbours(chapter.komik.chapters, chapter.komik.genres, chapter.chapterId);
  if (!nav.nextChapter && !nav.prevChapter) {
    const rows = await prisma.komikChapter.findMany({
      where: { komikId: chapter.komikId }, select: { chapterId: true },
    });
    const list = assignChapterNumbers(rows.filter((r) => isCanonicalChapterId(r.chapterId)).map((r) => ({ slug: r.chapterId })))
      .sort((a, b) => b.number - a.number);
    const i = list.findIndex((c) => c.slug === chapter.chapterId);
    if (i >= 0) nav = { ...nav, prevChapter: list[i + 1]?.slug ?? null, nextChapter: list[i - 1]?.slug ?? null };
  }
  return data({
    chapterId: chapter.chapterId,
    images,
    tier,
    initialPage,
    authenticated,
    mangaTitle: displayTitle(chapter.komik.title),
    detailHref: `/manga/${chapter.komik.slug}`,
    ...nav,
  }, { headers: publicCacheHeaders(args.request) });
}

export function meta({ data }: Route.MetaArgs) {
  if (!data) return seoMeta({ title: "Tidak ditemukan — KuroManga", noindex: true });
  const title = `${data.mangaTitle ?? "Komik"} ${data.chapterLabelText}`;
  return seoMeta({
    title: `${title} — Baca Online | KuroManga`,
    description: `Baca ${title} bahasa Indonesia online di KuroManga dengan reader vertikal yang nyaman di ponsel dan desktop.`,
    path: `/${encodeURIComponent(data.chapterId)}`,
    type: "article",
    jsonLd: breadcrumbJsonLd([
      { name: "Beranda", path: "/" },
      ...(data.mangaTitle && data.detailHref
        ? [{ name: data.mangaTitle, path: data.detailHref }]
        : []),
      { name: data.chapterLabelText, path: `/${encodeURIComponent(data.chapterId)}` },
    ]),
  });
}

export default function ChapterPage({ loaderData }: Route.ComponentProps) {
  return (
    <MangaReader
      chapterId={loaderData.chapterId}
      images={loaderData.images}
      tier={loaderData.tier}
      initialPage={loaderData.initialPage}
      authenticated={loaderData.authenticated}
      mangaTitle={loaderData.mangaTitle}
      detailHref={loaderData.detailHref}
      chapterLabelText={loaderData.chapterLabelText}
      prevChapter={loaderData.prevChapter}
      nextChapter={loaderData.nextChapter}
    />
  );
}

export function headers({ loaderHeaders }: { loaderHeaders: Headers }) {
  return loaderHeaders;
}
