import { publicCacheHeaders } from "~/lib/cache-headers";
import { data, Link, redirect, useSearchParams } from "react-router";
import type { Route } from "./+types/home";
import { getCover } from "~/lib/manga-card-helpers";
import TrendingSection from "~/components/home/TrendingSection";
import LatestSection from "~/components/home/LatestSection";
import PopularSection from "~/components/home/PopularSection";
import { SectionIcon } from "~/components/home/Stars";
import { chSlug, labelChapter } from "~/components/home/shared";
import HeroCarousel from "~/components/HeroCarousel";
import ContinueReading from "~/components/ContinueReading";
import GenrePills from "~/components/GenrePills";
import { prisma } from "~/lib/db.server";
import { extractGenres, mergeMetadata, metadataChapters, slimMetadata } from "~/lib/manga-types";
import { canonicalPageUrl, offsetForPage, pageCount, parsePage } from "~/lib/pagination";
import { fillPopular, rankKomikIds, windowStart } from "~/lib/popular";
import { formatCountId, parseViewCount } from "~/lib/format";
import { parseRating } from "~/lib/chapter-label";
import { assignChapterNumbers, chapterLabelShort, formatRating } from "~/lib/chapter-label";
import { seoMeta, websiteJsonLd } from "~/lib/seo";
import { dedupeChapters, genresWithResults, hasCanonicalChapters, latestTimestampKey, parseChapterDate, relativeChapterTime } from "~/lib/catalog";

export const meta: Route.MetaFunction = () =>
  seoMeta({
    title: "KuroManga — Baca Manga, Manhwa & Manhua Bahasa Indonesia",
    path: "/",
    jsonLd: websiteJsonLd(),
  });

const LATEST_PAGE_SIZE = 9;
const POPULAR_LIMIT = 10;
/** Over-fetch per window so unresolvable contentIds can be dropped and a
 *  komik read via several chapters still fills 10 ranked slots. */
const POPULAR_CANDIDATES = 50;

type PopularGroup = { contentId: string; _count: { contentId: number } };

/**
 * Popular from real data, never from a catalog slice:
 * - Weekly / Monthly: History reads (contentId = chapterId) whose updatedAt
 *   falls in the 7 / 30 day window.
 * - All Time: all Bookmark rows (no window).
 * contentId is mapped to a komik via KomikChapter.chapterId -> komikId; if
 * that misses (an old bookmark may store a komik id/slug directly), fall
 * back to a direct Komik id/slug match. Rows that map to no komik are
 * dropped. A window with no data returns an empty list — the UI says so
 * instead of substituting the same slice for every tab.
 */
async function loadPopular() {
  const now = new Date();
  const [weekly, monthly, allTime] = await Promise.all([
    prisma.history.groupBy({
      by: ["contentId"],
      where: { contentType: "komik", updatedAt: { gte: windowStart(now, 7) } },
      _count: { contentId: true },
      orderBy: { _count: { contentId: "desc" } },
      take: POPULAR_CANDIDATES,
    }),
    prisma.history.groupBy({
      by: ["contentId"],
      where: { contentType: "komik", updatedAt: { gte: windowStart(now, 30) } },
      _count: { contentId: true },
      orderBy: { _count: { contentId: "desc" } },
      take: POPULAR_CANDIDATES,
    }),
    prisma.bookmark.groupBy({
      by: ["contentId"],
      where: { contentType: "komik" },
      _count: { contentId: true },
      orderBy: { _count: { contentId: "desc" } },
      take: POPULAR_CANDIDATES,
    }),
  ]);

  const contentIds = [
    ...new Set(
      [...weekly, ...monthly, ...allTime].map((group) => group.contentId),
    ),
  ];
  const resolve = new Map<string, string>();
  if (contentIds.length > 0) {
    const chapters = await prisma.komikChapter.findMany({
      where: { chapterId: { in: contentIds } },
      select: { chapterId: true, komikId: true },
    });
    for (const chapter of chapters) resolve.set(chapter.chapterId, chapter.komikId);
    const unresolved = contentIds.filter((id) => !resolve.has(id));
    if (unresolved.length > 0) {
      const komiks = await prisma.komik.findMany({
        where: {
          OR: [{ id: { in: unresolved } }, { slug: { in: unresolved } }],
        },
        select: { id: true, slug: true },
      });
      const byIdOrSlug = new Map<string, string>();
      for (const komik of komiks) {
        byIdOrSlug.set(komik.id, komik.id);
        byIdOrSlug.set(komik.slug, komik.id);
      }
      for (const id of unresolved) {
        const hit = byIdOrSlug.get(id);
        if (hit) resolve.set(id, hit);
      }
    }
  }

  const toCounts = (groups: PopularGroup[]) =>
    groups.map((group) => ({ contentId: group.contentId, count: group._count.contentId }));
  const ranked = {
    weekly: rankKomikIds(toCounts(weekly), (id) => resolve.get(id), POPULAR_LIMIT),
    monthly: rankKomikIds(toCounts(monthly), (id) => resolve.get(id), POPULAR_LIMIT),
    allTime: rankKomikIds(toCounts(allTime), (id) => resolve.get(id), POPULAR_LIMIT),
  };
  const komikIds = [
    ...new Set(
      [...ranked.weekly, ...ranked.monthly, ...ranked.allTime].map((r) => r.komikId),
    ),
  ];
  const rows =
    komikIds.length > 0
      ? (await prisma.komik.findMany({
          where: { id: { in: komikIds } },
          select: { id: true, slug: true, title: true, genres: true, chapters: true,
            komikChapters: { orderBy: { createdAt: "desc" }, take: 1, select: { chapterId: true, createdAt: true } } },
        })).filter(hasCanonicalChapters)
          .map((r) => ({ ...r, chapters: slimMetadata(r.chapters, 0), genres: slimMetadata(r.genres, 0) }))
      : [];
  const byId = new Map(rows.map((row) => [row.id, row]));
  const pick = (list: { komikId: string }[]) =>
    list
      .map((entry) => byId.get(entry.komikId))
      .filter((row): row is (typeof rows)[number] => Boolean(row));
  return { weekly: pick(ranked.weekly), monthly: pick(ranked.monthly), allTime: pick(ranked.allTime) };
}

export async function loader({ request }: Route.LoaderArgs) {
  // Count first so ?latestPage= can be clamped before the page is fetched;
  // the heavy queries below then run in parallel.
  // Zero-canonical (unsynced) series are hidden from every home surface;
  // fetch a wide window, filter, then paginate latest over what remains.
  const requestedPage = parsePage(new URL(request.url).searchParams.get("latestPage"), 9999);
  const cardSelect = {
    id: true, slug: true, title: true, genres: true, chapters: true, updatedAt: true,
    komikChapters: { orderBy: { createdAt: "desc" as const }, take: 3, select: { chapterId: true, createdAt: true } },
  };
  const slim = <T extends { chapters: unknown; genres: unknown }>(rows: T[]) =>
    rows.map((r) => {
      const numbered = assignChapterNumbers(dedupeChapters(metadataChapters(r.chapters, r.genres)));
      const top = [...numbered].sort((a, b) => b.number - a.number).slice(0, 3)
        .map((c) => { const t = relativeChapterTime(c.date ?? c.releaseTime);
          return { slug: c.slug, label: chapterLabelShort([c.title, c.slug], c.number), date: t.label, isNew: t.isNew }; });
      const latestAt = Math.max(0, ...numbered.map((c) =>
        parseChapterDate(c.date ?? c.releaseTime)?.getTime() ?? 0));
      return { ...r, metaChapterCount: numbered.length, topChapters: top, latestAt,
        chapters: slimMetadata(r.chapters), genres: slimMetadata(r.genres) };
    });
  const [all, popular] = await Promise.all([
    prisma.komik.findMany({ select: { ...cardSelect, _count: { select: { komikChapters: true } } },
      orderBy: { updatedAt: "desc" } }).then((rows) => slim(rows.filter(hasCanonicalChapters))),
    loadPopular(),
  ]);
  // Genre list from the same snapshot as the listing (catalog does
  // the same); the cached listGenres diverged between pages/loads.
  const genres = genresWithResults(all);
  // Sparse real tabs are completed from distinct real metrics (rating /
  // newest chapter / views / chapter count), never by copying another tab's list.
  const candidates = all.map((item) => {
    const meta = mergeMetadata(item.chapters, item.genres);
    return { ...item, rating: parseRating(meta.rating) ?? 0,
      views: parseViewCount(meta.reader), chaptersCount: item.metaChapterCount };
  });
  const byId = new Map(candidates.map((item) => [item.id, item]));
  const withMetrics = (items: typeof popular.weekly) =>
    items.map((item) => byId.get(item.id) ?? { ...item, rating: 0, views: 0, chaptersCount: 0, latestAt: 0 });
  const filledPopular = {
    weekly: fillPopular(withMetrics(popular.weekly), candidates, "rating", POPULAR_LIMIT),
    monthly: fillPopular(withMetrics(popular.monthly), candidates, "views", POPULAR_LIMIT),
    allTime: fillPopular(withMetrics(popular.allTime), candidates, "chaptersCount", POPULAR_LIMIT),
  };
  const total = all.length;
  const latestPageCount = pageCount(total, LATEST_PAGE_SIZE);
  const canonical = canonicalPageUrl(new URL(request.url), "latestPage", latestPageCount);
  if (canonical) throw redirect(canonical, 301);
  const latestPage = Math.min(requestedPage, Math.max(latestPageCount, 1));
  const manga = all.slice(0, 24);
  // Update terbaru sorts by the newest chapter's actual date, not the
  // row's sync time; undated series fall back to updatedAt.
  // Same latest key + tiebreak as catalog "Terbaru" so both lists agree.
  const snapshot = Date.now();
  const byChapterDate = [...all].sort((a, b) =>
    latestTimestampKey(b.latestAt || new Date(b.updatedAt).getTime(), snapshot) -
    latestTimestampKey(a.latestAt || new Date(a.updatedAt).getTime(), snapshot) ||
    a.title.localeCompare(b.title, "id") || a.slug.localeCompare(b.slug) || a.id.localeCompare(b.id));
  const latest = byChapterDate.slice(offsetForPage(latestPage, LATEST_PAGE_SIZE),
    offsetForPage(latestPage, LATEST_PAGE_SIZE) + LATEST_PAGE_SIZE);
  return data({ manga, latest, latestPage, latestPageCount, total, genres, popular: filledPopular }, { headers: publicCacheHeaders(request) });
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const { manga, latest, latestPage, latestPageCount, total, genres, popular } = loaderData;
  const [searchParams] = useSearchParams();
  const hero = manga.slice(0, 9);
  const trending = manga.slice(9, 24);

  return (
    <div className="pb-16">

      {/* ── HERO: EMBLA COVER CAROUSEL (center-active, drag + hover) ── */}
      <HeroCarousel
        slides={hero.map((item) => {
          const slug = item.topChapters[0]?.slug ?? chSlug(item);
          const meta = mergeMetadata(item.chapters, item.genres);
          return {
            id: item.id,
            href: slug ? `/${slug}` : `/manga/${item.slug}`,
            title: item.title,
            cover: getCover(item.chapters),
            rating: formatRating(meta.rating),
            chapterLabel: item.topChapters[0]?.label ?? (slug ? labelChapter(slug) : undefined),
            genres: (meta.genres?.map((g) => g.title ?? g.name).filter((g): g is string => Boolean(g)).length
              ? meta.genres!.map((g) => g.title ?? g.name).filter((g): g is string => Boolean(g))
              : extractGenres(item.genres).map((g) => g.name)),
            synopsis: meta.synopsis,
            status: meta.status,
            chapterCount: item.metaChapterCount || item.komikChapters.length,
            detailHref: `/manga/${item.slug}`,
          };
        })}
      />

      {/* ── BODY: TRENDING+LATEST (left) + RANKING (right) ── */}
      <div className="ks-container mt-4">
        <div className="mb-6 empty:hidden"><ContinueReading /></div>
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          {/* ── LEFT: TRENDING + LATEST ── */}
          <div className="flex min-w-0 flex-col gap-6">
            <TrendingSection items={trending} />
            <LatestSection items={latest.slice(0, LATEST_PAGE_SIZE)} latestPage={latestPage} latestPageCount={latestPageCount} searchParams={searchParams} />
          </div>

          {/* ── RIGHT: POPULAR SIDEBAR ── */}
          <aside className="flex w-full min-w-0 flex-col gap-6 lg:sticky lg:top-20">
            <PopularSection popular={popular} />
            <section className="ks-panel" aria-label="Jelajahi katalog">
              <p className="font-display text-lg font-extrabold tracking-tight">{formatCountId(total)} judul siap dibaca</p>
              <p className="mt-1 text-sm leading-6 text-muted">Filter genre, cari judul favorit, dan lanjutkan chapter terbaru.</p>
              <div className="mt-4 flex flex-wrap gap-2"><Link to="/manga" className="ks-focus ks-btn-primary">Katalog</Link><Link to="/search" className="ks-focus ks-btn-ghost">Cari judul</Link></div>
            </section>
            {genres.length > 0 && (
              <section className="ks-panel" aria-labelledby="genre-heading">
                <div className="ks-section-head !mb-4">
                  <h2 id="genre-heading" className="ks-section-title"><SectionIcon d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />Genre</h2>
                </div>
                <GenrePills genres={genres} limit={10} />
              </section>
            )}
          </aside>
        </div>

      </div>
    </div>
  );
}
export function headers({ loaderHeaders }: { loaderHeaders: Headers }) {
  return loaderHeaders;
}
