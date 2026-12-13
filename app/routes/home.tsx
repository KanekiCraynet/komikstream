import { useState } from "react";
import { publicCacheHeaders } from "~/lib/cache-headers";
import { data, Link, useSearchParams } from "react-router";
import type { Route } from "./+types/home";
import { getCover, initials } from "~/components/MangaCard";
import HeroCarousel from "~/components/HeroCarousel";
import TrendingRail from "~/components/TrendingRail";
import GenrePills from "~/components/GenrePills";
import { prisma } from "~/lib/db.server";
import { listGenres } from "~/lib/genres.server";
import { extractGenres, mergeMetadata, metadataChapters, slimMetadata } from "~/lib/manga-types";
import { offsetForPage, pageCount, pageHref, parsePage } from "~/lib/pagination";
import { rankKomikIds, windowStart } from "~/lib/popular";
import { assignChapterNumbers, chapterLabel, chapterLabelShort, formatRating, isCanonicalChapterId, imgProxy } from "~/lib/chapter-label";
import { seoMeta, websiteJsonLd } from "~/lib/seo";
import { hasCanonicalChapters, parseChapterDate, relativeChapterTime } from "~/lib/catalog";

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

/** Tab order in the sidebar; index = rankingPeriod state in the component. */
const POPULAR_PERIODS = [
  { key: "weekly", label: "Mingguan", empty: "Belum ada bacaan dalam 7 hari terakhir." },
  { key: "monthly", label: "Bulanan", empty: "Belum ada bacaan dalam 30 hari terakhir." },
  { key: "allTime", label: "Sepanjang waktu", empty: "Belum ada bookmark." },
] as const;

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
      const numbered = assignChapterNumbers(metadataChapters(r.chapters, r.genres));
      const top = [...numbered].sort((a, b) => b.number - a.number).slice(0, 3)
        .map((c) => { const t = relativeChapterTime(c.date ?? c.releaseTime);
          return { slug: c.slug, label: chapterLabelShort([c.title, c.slug], c.number), date: t.label, isNew: t.isNew }; });
      const latestAt = Math.max(0, ...numbered.map((c) =>
        parseChapterDate(c.date ?? c.releaseTime)?.getTime() ?? 0));
      return { ...r, metaChapterCount: numbered.length, topChapters: top, latestAt,
        chapters: slimMetadata(r.chapters), genres: slimMetadata(r.genres) };
    });
  const [all, genres, popular] = await Promise.all([
    prisma.komik.findMany({ select: { ...cardSelect, _count: { select: { komikChapters: true } } },
      orderBy: { updatedAt: "desc" } }).then((rows) => slim(rows.filter(hasCanonicalChapters))),
    listGenres(),
    loadPopular(),
  ]);
  const total = all.length;
  const latestPageCount = pageCount(total, LATEST_PAGE_SIZE);
  const latestPage = Math.min(requestedPage, Math.max(latestPageCount, 1));
  const manga = all.slice(0, 24);
  // Update terbaru sorts by the newest chapter's actual date, not the
  // row's sync time; undated series fall back to updatedAt.
  const byChapterDate = [...all].sort((a, b) =>
    (b.latestAt || new Date(b.updatedAt).getTime()) -
    (a.latestAt || new Date(a.updatedAt).getTime()));
  const latest = byChapterDate.slice(offsetForPage(latestPage, LATEST_PAGE_SIZE),
    offsetForPage(latestPage, LATEST_PAGE_SIZE) + LATEST_PAGE_SIZE);
  return data({ manga, latest, latestPage, latestPageCount, total, genres, popular }, { headers: publicCacheHeaders(request) });
}

const labelChapter = (id: string) => chapterLabelShort(id);
function chSlug(item: { komikChapters: { chapterId: string }[] }): string | undefined {
  const id = item.komikChapters[0]?.chapterId;
  return isCanonicalChapterId(id) ? id : undefined;
}
/** Five-star row used by the trending cards. Generic star glyph, no external asset. */
function Stars({ rating }: { rating?: string }) {
  const value = Math.min(10, Math.max(0, parseFloat((rating ?? "").replace(",", ".")) || 0));
  const row = (cls: string) => (
    <span className="flex gap-0.5" aria-hidden="true">
      {Array.from({ length: 5 }, (_, i) => (
        <svg key={i} className={`h-3 w-3 shrink-0 ${cls}`} viewBox="0 0 24 24">
          <path d="M12 2.5l2.9 5.9 6.5.95-4.7 4.58 1.11 6.47L12 17.4l-5.81 3-1.11-6.47L.38 9.35l6.5-.95z" />
        </svg>
      ))}
    </span>
  );
  return (
    <span className="relative inline-flex" role="img" aria-label={`Rating ${rating ?? "-"}`}>
      {row("fill-white/15 text-white/15")}
      <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${value * 10}%` }}>{row("fill-gold text-gold")}</span>
    </span>
  );
}
const SectionIcon = ({ d }: { d: string }) => (
  <span className="ks-section-icon" aria-hidden="true">
    <svg className="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d={d} /></svg>
  </span>
);
export default function Home({ loaderData }: Route.ComponentProps) {
  const { manga, latest, latestPage, latestPageCount, total, genres, popular } = loaderData;
  const [searchParams] = useSearchParams();
  const hero = manga.slice(0, 9);
  const trending = manga.slice(9, 24);
  const [rankingPeriod, setRankingPeriod] = useState(0);
  const popularLists = [popular.weekly, popular.monthly, popular.allTime];
  const popularList = (popularLists[rankingPeriod]?.length ? popularLists[rankingPeriod] : manga.slice(0, 10)) ?? [];
  const latestFeed = latest.slice(0, LATEST_PAGE_SIZE);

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
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          {/* ── LEFT: TRENDING + LATEST ── */}
          <div className="flex min-w-0 flex-col gap-6">
            {/* TRENDING HEADER */}
            <section aria-labelledby="trending-heading" className="ks-panel">
              <div className="ks-section-head">
                <h2 id="trending-heading" className="ks-section-title"><SectionIcon d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5z" />Trending</h2>
                <Link to="/manga" className="ks-focus ks-pill-action">Semua komik</Link>
              </div>
              {/* TRENDING CARD RAIL */}
              <TrendingRail>
                {trending.map((item) => {
                  const m = mergeMetadata(item.chapters, item.genres);
                  const slug = item.topChapters[0]?.slug ?? chSlug(item);
                  return (
                    <div key={item.id} className="w-[144px] flex-shrink-0 lg:w-[calc(20%_-_0.6rem_-_1px)]">
                      <Link
                        to={slug ? `/${slug}` : `/manga/${item.slug}`}
                        className="ks-focus group block cursor-pointer"
                      >
                        <div className="relative aspect-[3/4] overflow-hidden rounded-lg border border-border bg-white/[0.07] transition duration-300 group-hover:-translate-y-1 group-hover:border-purple/60">
                          {getCover(item.chapters) ? (
                            <img referrerPolicy="no-referrer"
                              src={getCover(item.chapters)!}
                              alt={item.title}
                              className="h-full w-full bg-white/[0.07] object-cover object-top transition duration-500 group-hover:scale-[1.06]"
                              loading="lazy"
                              draggable={false}
                            />
                          ) : (
                            <div className="flex h-full flex-col items-center justify-center gap-1 bg-elevated" aria-hidden="true"><span className="font-display text-3xl font-extrabold text-purple-soft">{initials(item.title)}</span><span className="text-[9px] font-bold uppercase tracking-[0.2em] text-white/60">KuroManga</span></div>
                          )}
                        </div>
                        <div className="mt-2">
                          <span className="block truncate text-sm font-semibold leading-5 text-white/95 transition-colors group-hover:text-purple-soft">
                            {item.title}
                          </span>
                          <span className="mt-0.5 block h-5 truncate text-[13px] leading-5 text-muted">{slug ? (item.topChapters[0]?.label ?? labelChapter(slug)) : "\u00a0"}</span>
                          <div className="mt-0.5 flex h-4 items-center text-xs font-bold text-muted">
                            {m.rating ? <div className="flex items-center gap-0.5"><Stars rating={m.rating} /><span className="ml-1 text-xs text-muted">{m.rating}</span></div> : <span aria-hidden="true">{"\u00a0"}</span>}
                          </div>
                        </div>
                      </Link>
                    </div>
                  );
                })}
              </TrendingRail>
            </section>

            {/* LATEST UPDATES */}
            <section aria-labelledby="latest-heading" className="ks-panel">
              <div className="ks-section-head">
                <h2 id="latest-heading" className="ks-section-title"><SectionIcon d="M12 8v4l3 3m6-3a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" />Update terbaru</h2>
                <Link to="/manga" className="ks-focus ks-pill-action">Lihat semua</Link>
              </div>
              {latestFeed.length ? (
                <div className="grid grid-cols-1 gap-x-6 xl:grid-cols-2">
                  {latestFeed.map((item) => {
                    const slug = item.topChapters[0]?.slug ?? chSlug(item);
                    return (
                      <article key={item.id} className="flex gap-4 border-b border-border/60 py-4 last:border-b-0">
                        <Link
                          to={slug ? `/${slug}` : `/manga/${item.slug}`}
                          className="ks-focus group h-[120px] w-[90px] shrink-0 overflow-hidden rounded-lg border border-border"
                        >
                          {getCover(item.chapters) ? (
                            <img referrerPolicy="no-referrer"
                              src={getCover(item.chapters)!}
                              alt={`${item.title} cover`}
                              className="h-full w-full bg-white/[0.07] object-cover object-top transition duration-500 group-hover:scale-[1.05]"
                              loading="lazy"
                              onError={(e) => {
                                const i = e.currentTarget;
                                const cover = getCover(item.chapters);
                                if (!i.dataset.proxied && cover) { i.dataset.proxied = "1"; i.src = imgProxy(cover); }
                                else { i.onerror = null; i.src = "/images/default-cover.svg"; }
                              }}
                            />
                          ) : (
<div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-elevated" aria-hidden="true"><span className="font-display text-2xl font-extrabold text-purple-soft">{initials(item.title)}</span></div>
                          )}
                        </Link>
                        <div className="flex min-w-0 flex-1 flex-col">
                          <Link to={slug ? `/${slug}` : `/manga/${item.slug}`} className="ks-focus rounded-sm">
                            <h3 className="mb-2.5 line-clamp-2 text-[15px] font-bold leading-5 transition-colors hover:text-purple-soft">{item.title}</h3>
                          </Link>
                          {item.topChapters.length ? (
                            <div className="flex flex-col sm:pl-2">
                              {item.topChapters.map((chapter) => (
                                <Link key={chapter.slug} to={`/${chapter.slug}`} className="ks-focus group/ch -mx-2 grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-2 transition hover:bg-white/[0.04]">
                                  <span className="flex min-w-0 items-center gap-2">
                                    <span className="truncate text-sm font-medium text-white/75 transition-colors group-hover/ch:text-purple-soft">{chapter.label}</span>
                                    {chapter.isNew && <span className="shrink-0 rounded-full bg-purple px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white">Baru</span>}
                                  </span>
                                  {chapter.date && <time className="shrink-0 text-[11px] tabular-nums text-white/60">{chapter.date}</time>}
                                </Link>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs leading-5 text-white/75">
                              {[extractGenres(item.genres).slice(0, 3).map((g) => g.name).join(", "),
                                mergeMetadata(item.chapters, item.genres).status,
                                formatRating(mergeMetadata(item.chapters, item.genres).rating) ? `★ ${formatRating(mergeMetadata(item.chapters, item.genres).rating)}` : undefined,
                               ].filter(Boolean).join(" · ") ||
                                `Baru ditambahkan · ${new Date(item.updatedAt).toLocaleDateString("id", { day: "numeric", month: "short", year: "numeric" })}`}
                            </p>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="ks-surface rounded-2xl px-6 py-16 text-center"><p className="text-sm text-white/70">Belum ada update terbaru.</p><Link to="/manga" className="ks-focus ks-btn-primary mt-5">Jelajahi katalog</Link></div>
              )}

              {latestPageCount > 1 && (
                <nav className="mt-6 flex items-center justify-center gap-1.5" aria-label="Pagination update terbaru">
                  <Link to={pageHref(searchParams, "latestPage", latestPage - 1)} aria-label="Halaman sebelumnya" aria-disabled={latestPage === 1}
                    className={`ks-focus ks-page-btn px-0 ${latestPage === 1 ? "pointer-events-none opacity-40" : ""}`}>‹</Link>
                  {[...new Set([1, latestPage - 1, latestPage, latestPage + 1, latestPageCount].filter((n) => n >= 1 && n <= latestPageCount))]
                    .sort((a, b) => a - b)
                    .flatMap((pageNum, i, arr) => [
                      ...(i > 0 && pageNum - arr[i - 1] > 1 ? [<span key={`gap-${pageNum}`} className="px-1 text-faint" aria-hidden="true">…</span>] : []),
                      <Link key={pageNum} to={pageHref(searchParams, "latestPage", pageNum)} aria-label={`Halaman ${pageNum}`}
                        aria-current={latestPage === pageNum ? "page" : undefined}
                        className={`ks-focus ks-page-btn px-0 ${latestPage === pageNum ? "border-purple bg-purple text-white hover:bg-purple-hover" : ""}`}>{pageNum}</Link>,
                    ])}
                  <Link to={pageHref(searchParams, "latestPage", latestPage + 1)} aria-label="Halaman berikutnya" aria-disabled={latestPage === latestPageCount}
                    className={`ks-focus ks-page-btn px-0 ${latestPage === latestPageCount ? "pointer-events-none opacity-40" : ""}`}>›</Link>
                </nav>
              )}
            </section>
          </div>

          {/* ── RIGHT: POPULAR SIDEBAR ── */}
          <aside className="flex w-full min-w-0 flex-col gap-6 lg:sticky lg:top-20">
            <section className="ks-panel" aria-labelledby="popular-heading">
            <div className="mb-3">
              <div className="ks-section-head !mb-3">
                <h2 id="popular-heading" className="ks-section-title"><SectionIcon d="M8 21h8m-4-4v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a2 2 0 0 0 2 4h1m10-4h3a2 2 0 0 1-2 4h-1" />Populer</h2>
              </div>
              <div className="grid h-12 w-full grid-cols-3 gap-1 rounded-lg border border-border bg-ink/40 p-1" role="tablist" aria-label="Periode popular">
                {POPULAR_PERIODS.map(({ label: period }, index) => (
                  <button
                    key={period}
                    type="button"
                    role="tab"
                    aria-selected={rankingPeriod === index}
                    aria-label={period}
                    onClick={() => setRankingPeriod(index)}
                    className={`ks-focus flex cursor-pointer items-center justify-center whitespace-nowrap rounded-md px-2 text-xs font-semibold transition ${rankingPeriod === index ? "bg-purple text-white" : "text-white/75 hover:text-white"}`}
                  >
                    {period === "Sepanjang waktu" ? "Semua" : period}
                  </button>
                ))}
              </div>
            </div>
            {popularList.length ? (
              <ol className="flex flex-col">
                {popularList.map((item, index) => {
                  const meta = mergeMetadata(item.chapters, item.genres);
                  const popGenres = (meta.genres?.map((g) => g.title ?? g.name).filter(Boolean) as string[] | undefined)?.length ? meta.genres!.map((g) => g.title ?? g.name).filter(Boolean) as string[] : extractGenres(item.genres).map((g) => g.name);
                  return (
                    <li key={item.id}>
                      <Link
                        to={chSlug(item) ? `/${chSlug(item)}` : `/manga/${item.slug}`}
                        className="ks-focus group relative flex cursor-pointer gap-3.5 border-b border-border/60 py-3 transition last:border-b-0 hover:bg-white/[0.02]"
                      >
                        <div className="relative flex-shrink-0">
                          <div className="overflow-hidden rounded-md">
                            {getCover(item.chapters) ? (
                              <img referrerPolicy="no-referrer"
                                src={getCover(item.chapters)!}
                                alt={item.title}
                                className="h-[74px] w-14 bg-white/[0.07] object-cover transition-transform duration-300 group-hover:scale-105"
                                loading="lazy"
                              />
                            ) : (
                              <div className="h-[74px] w-14 bg-elevated" />
                            )}
                          </div>
                          <span className={`absolute -left-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full text-xs font-extrabold shadow-lg ${index < 3 ? "bg-purple text-white" : "bg-elevated text-white/60 border border-white/10"}`}>{index + 1}</span>
                        </div>
                        <div className="min-w-0 flex-1 overflow-hidden">
                          <span className="line-clamp-2 block text-sm font-bold leading-5 text-white/90 transition-colors group-hover:text-purple-soft">
                            {item.title}
                          </span>
                          <p className="mt-1 line-clamp-1 h-4 text-xs leading-4 text-faint">
                            {popGenres.length > 0 && <><span>Genre: </span><span className="font-semibold text-white/80">{popGenres.slice(0, 3).join(", ")}</span></>}
                          </p>
                          <div className="mt-1 flex h-4 items-center">
                            {formatRating(meta.rating) && <><div className="flex items-center gap-0.5"><Stars rating={formatRating(meta.rating)} /></div><span className="ml-1.5 text-xs font-bold text-gold">{formatRating(meta.rating)}</span></>}
                          </div>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <div className="py-6 text-center"><p className="text-xs text-white/60">{POPULAR_PERIODS[rankingPeriod]?.empty ?? "Belum ada data."}</p><Link to="/manga" className="ks-focus ks-btn-ghost mt-4">Jelajahi katalog</Link></div>
            )}

            </section>
            <section className="ks-panel" aria-label="Jelajahi katalog">
              <p className="font-display text-lg font-extrabold tracking-tight">{total} judul siap dibaca</p>
              <p className="mt-1 text-sm leading-6 text-white/70">Filter genre, cari judul favorit, dan lanjutkan chapter terbaru.</p>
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

        {/* ── CATALOG CTA ── */}
        <section className="mt-8">
          <div className="ks-panel text-center sm:flex sm:items-center sm:justify-between sm:text-left">
            <div>
              <p className="font-display text-xl font-extrabold tracking-tight">Ada {total} judul untuk dijelajahi</p>
              <p className="mt-1 text-sm text-white/70">Dari rilis terbaru sampai seri legendaris.</p>
            </div>
            <Link to="/manga" className="ks-focus ks-btn-primary mt-4 shrink-0 sm:mt-0">
              Jelajahi semua
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
export function headers({ loaderHeaders }: { loaderHeaders: Headers }) {
  return loaderHeaders;
}
