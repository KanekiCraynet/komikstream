import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import type { Route } from "./+types/home";
import { getCover, initials } from "~/components/MangaCard";
import HeroCarousel from "~/components/HeroCarousel";
import TrendingRail from "~/components/TrendingRail";
import GenrePills from "~/components/GenrePills";
import { prisma } from "~/lib/db.server";
import { listGenres } from "~/lib/genres.server";
import { extractGenres, mergeMetadata, metadataChapters, parseMangaMetadata, slimMetadata } from "~/lib/manga-types";
import { offsetForPage, pageCount, pageHref, parsePage } from "~/lib/pagination";
import { rankKomikIds, windowStart } from "~/lib/popular";
import { chapterLabel, chapterLabelShort } from "~/lib/chapter-label";

export const meta: Route.MetaFunction = () => [{ title: "KomikStream — Baca Manga" }];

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
        })).map((r) => ({ ...r, chapters: slimMetadata(r.chapters, 0), genres: slimMetadata(r.genres, 0) }))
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
  const total = await prisma.komik.count();
  const latestPageCount = pageCount(total, LATEST_PAGE_SIZE);
  const latestPage = parsePage(
    new URL(request.url).searchParams.get("latestPage"),
    latestPageCount,
  );
  const cardSelect = {
    id: true, slug: true, title: true, genres: true, chapters: true, updatedAt: true,
    komikChapters: { orderBy: { createdAt: "desc" as const }, take: 3, select: { chapterId: true, createdAt: true } },
  };
  const slim = <T extends { chapters: unknown; genres: unknown }>(rows: T[]) =>
    rows.map((r) => ({ ...r, metaChapterCount: metadataChapters(r.chapters, r.genres).length, chapters: slimMetadata(r.chapters), genres: slimMetadata(r.genres) }));
  const [manga, latest, genres, popular] = await Promise.all([
    prisma.komik.findMany({ select: cardSelect, orderBy: { updatedAt: "desc" }, take: 24 }).then(slim),
    prisma.komik.findMany({ select: cardSelect, orderBy: { updatedAt: "desc" },
      skip: offsetForPage(latestPage, LATEST_PAGE_SIZE), take: LATEST_PAGE_SIZE }).then(slim),
    listGenres(),
    loadPopular(),
  ]);
  return { manga, latest, latestPage, latestPageCount, total, genres, popular };
}

const labelChapter = (id: string) => chapterLabelShort(id);
function chSlug(item: { komikChapters: { chapterId: string }[] }): string | undefined {
  return item.komikChapters[0]?.chapterId;
}
/** Five-star row used by the trending cards. Generic star glyph, no external asset. */
function Stars() {
  return (
    <>
      {Array.from({ length: 5 }, (_, i) => (
        <svg key={i} className="h-3 w-3 fill-gold text-gold" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 2.5l2.9 5.9 6.5.95-4.7 4.58 1.11 6.47L12 17.4l-5.81 3-1.11-6.47L.38 9.35l6.5-.95z" />
        </svg>
      ))}
    </>
  );
}
function relativeTime(d: Date | string): string {
  const diff = Date.now() - new Date(d).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 60) return m <= 1 ? "baru saja" : `${m} mnt lalu`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} jam lalu`;
  const days = Math.floor(h / 24);
  if (days < 30) return `${days} hari lalu`;
  return new Date(d).toLocaleDateString("id", { day: "numeric", month: "short" });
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
          const slug = chSlug(item);
          const meta = mergeMetadata(item.chapters, item.genres);
          return {
            id: item.id,
            href: slug ? `/${slug}` : `/manga/${item.slug}`,
            title: item.title,
            cover: getCover(item.chapters),
            rating: meta.rating ? String(meta.rating) : undefined,
            chapterLabel: slug ? labelChapter(slug) : undefined,
            genres: (meta.genres?.map((g) => g.title ?? g.name).filter((g): g is string => Boolean(g)).length
              ? meta.genres!.map((g) => g.title ?? g.name).filter((g): g is string => Boolean(g))
              : extractGenres(item.genres).map((g) => g.name)),
            synopsis: meta.synopsis,
            status: meta.status,
            chapterCount: Math.max(item.komikChapters.length, item.metaChapterCount),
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
                  const m = parseMangaMetadata(item.genres);
                  const slug = chSlug(item);
                  return (
                    <div key={item.id} className="w-[144px] flex-shrink-0 md:w-[150px]">
                      <Link
                        to={slug ? `/${slug}` : `/manga/${item.slug}`}
                        className="ks-focus group block cursor-pointer"
                      >
                        <div className="relative aspect-[3/4] overflow-hidden rounded-lg border border-border bg-elevated transition duration-300 group-hover:-translate-y-1 group-hover:border-purple/60">
                          {getCover(item.chapters) ? (
                            <img referrerPolicy="no-referrer"
                              src={getCover(item.chapters)!}
                              alt={item.title}
                              className="h-full w-full object-cover object-top transition duration-500 group-hover:scale-[1.06]"
                              loading="lazy"
                              draggable={false}
                            />
                          ) : (
                            <div className="flex h-full flex-col items-center justify-center gap-1 bg-elevated" aria-hidden="true"><span className="font-display text-3xl font-extrabold text-purple-soft">{initials(item.title)}</span><span className="text-[9px] font-bold uppercase tracking-[0.2em] text-white/40">KomikStream</span></div>
                          )}
                        </div>
                        <div className="mt-2">
                          <span className="block truncate text-sm font-semibold leading-5 text-white/95 transition-colors group-hover:text-purple-soft">
                            {item.title}
                          </span>
                          {slug && (
                            <span className="mt-0.5 block truncate text-[13px] text-muted">{labelChapter(slug)}</span>
                          )}
                          {m.rating && (
                            <div className="mt-0.5 flex text-xs font-bold text-muted">
                              <div className="flex items-center gap-0.5">
                                <Stars />
                                <span className="ml-1 text-xs text-muted">{m.rating}</span>
                              </div>
                            </div>
                          )}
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
                    const slug = chSlug(item);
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
                              className="h-full w-full object-cover object-top transition duration-500 group-hover:scale-[1.05]"
                              loading="lazy"
                              onError={(e) => {
                                e.currentTarget.onerror = null;
                                e.currentTarget.src = "/images/default-cover.webp";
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
                          {item.komikChapters.length > 0 ? (
                            <div className="flex flex-col sm:pl-2">
                              {item.komikChapters.slice(0, 3).map((chapter) => (
                                <Link
                                  key={chapter.chapterId}
                                  to={`/${chapter.chapterId}`}
                                  className="ks-focus group/ch -mx-2 grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-2 transition hover:bg-white/[0.04]"
                                >
                                  <span className="flex min-w-0 items-center gap-1.5">
                                    <span className="shrink-0 text-sm font-medium text-white/75 transition-colors group-hover/ch:text-purple-soft">
                                      {labelChapter(chapter.chapterId)}
                                    </span>
                                  </span>
                                  <time className="shrink-0 text-[11px] tabular-nums text-white/60" dateTime={new Date(chapter.createdAt).toISOString()}>
                                    {relativeTime(chapter.createdAt)}
                                  </time>
                                </Link>
                              ))}
                            </div>
                          ) : metadataChapters(item.chapters, item.genres).length ? (
                            <div className="flex flex-col sm:pl-2">
                              {metadataChapters(item.chapters, item.genres).slice(0, 3).map((chapter) => (
                                <Link key={chapter.slug} to={`/${chapter.slug}`} className="ks-focus group/ch -mx-2 grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-2 transition hover:bg-white/[0.04]">
                                  <span className="truncate text-sm font-medium text-white/75 transition-colors group-hover/ch:text-purple-soft">{chapterLabel(chapter.title ?? chapter.slug)}</span>
                                  {(chapter.date ?? chapter.releaseTime) && <time className="shrink-0 text-[11px] tabular-nums text-white/60">{chapter.date ?? chapter.releaseTime}</time>}
                                </Link>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs leading-5 text-white/55">
                              {[extractGenres(item.genres).slice(0, 3).map((g) => g.name).join(", "),
                                mergeMetadata(item.chapters, item.genres).status,
                                mergeMetadata(item.chapters, item.genres).rating ? `★ ${mergeMetadata(item.chapters, item.genres).rating}` : undefined,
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
                <div className="ks-surface rounded-2xl py-16 text-center text-sm text-white/50">Belum ada data.</div>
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
                    className={`ks-focus flex cursor-pointer items-center justify-center whitespace-nowrap rounded-md px-2 text-xs font-semibold transition ${rankingPeriod === index ? "bg-purple text-white" : "text-white/55 hover:text-white"}`}
                  >
                    {period === "Sepanjang waktu" ? "Semua" : period}
                  </button>
                ))}
              </div>
            </div>
            {popularList.length ? (
              <ol className="flex flex-col">
                {popularList.map((item, index) => {
                  const meta = parseMangaMetadata(item.chapters);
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
                                className="h-[74px] w-14 object-cover transition-transform duration-300 group-hover:scale-105"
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
                          {meta.genres && meta.genres.length > 0 && (
                            <p className="mt-1 line-clamp-1 text-xs leading-tight text-faint">
                              <span>Genre: </span>
                              <span className="font-semibold text-white/80">
                                {meta.genres.slice(0, 3).map((g) => g.title ?? g.name).join(", ")}
                              </span>
                            </p>
                          )}
                          {meta.rating && (
                            <div className="mt-1 flex items-center">
                              <div className="flex items-center gap-0.5"><Stars /></div>
                              <span className="ml-1.5 text-xs text-muted">{meta.rating}</span>
                            </div>
                          )}
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="py-4 text-center text-xs text-white/40">{POPULAR_PERIODS[rankingPeriod]?.empty ?? "Belum ada data."}</p>
            )}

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
              <p className="mt-1 text-sm text-white/50">Dari rilis terbaru sampai seri legendaris.</p>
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