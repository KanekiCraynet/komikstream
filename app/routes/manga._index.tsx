import { useEffect, useRef, useState, type MouseEvent, type SubmitEvent } from "react";
import { data, Link, redirect, useSearchParams } from "react-router";
import { publicCacheHeaders } from "~/lib/cache-headers";
import type { Route } from "./+types/manga._index";
import MangaCard from "~/components/MangaCard";
import { getCover } from "~/lib/manga-card-helpers";
import GenrePills from "~/components/GenrePills";
import { prisma } from "~/lib/db.server";
import { extractGenres, mergeMetadata, latestChapterMeta, ratingOf, slimMetadata } from "~/lib/manga-types";
import { CATALOG_SORTS, CATALOG_STATUSES, CATALOG_TYPES, filterSortCatalog, genresWithResults, parseCatalogFilters } from "~/lib/catalog";
import { canonicalPageUrl, offsetForPage, pageCount, pageHref, pageWindow, parsePage } from "~/lib/pagination";
import PageButton from "~/components/PageButton";
import { seoMeta, breadcrumbJsonLd } from "~/lib/seo";
import { formatCountId } from "~/lib/format";

export function meta({ data }: Route.MetaArgs) {
  const genre = data?.genreSlug
    ? data.genres.find((g) => g.slug === data.genreSlug)?.name
    : null;
  const pageSuffix = data && data.page > 1 ? ` — Halaman ${data.page}` : "";
  return seoMeta({
    title: genre ? `Manga Genre ${genre}${pageSuffix} — KuroManga` : `Katalog Manga${pageSuffix} — KuroManga`,
    description: genre
      ? `Daftar manga, manhwa, dan manhua genre ${genre} bahasa Indonesia di KuroManga, lengkap dengan chapter terbaru.`
      : "Jelajahi katalog manga, manhwa, dan manhua bahasa Indonesia di KuroManga. Filter per genre dan baca chapter terbaru.",
    path: genre ? `/manga?genre=${data!.genreSlug}` : "/manga",
    jsonLd: breadcrumbJsonLd([
      { name: "Beranda", path: "/" },
      { name: "Katalog", path: "/manga" },
    ]),
  });
}

const PAGE_SIZE = 30;
const slimItems = <T extends { chapters: unknown; genres: unknown }>(rows: T[]) =>
  rows.map((r) => ({ ...r, rating: ratingOf(r.chapters, r.genres), metaChapterCount: latestChapterMeta(r.chapters, r.genres)?.count ?? 0, latest: latestChapterMeta(r.chapters, r.genres),
    chapters: slimMetadata(r.chapters, 1), genres: slimMetadata(r.genres, 1) }));

export async function loader(args: Route.LoaderArgs) {
  const params = new URL(args.request.url).searchParams;
  const filters = parseCatalogFilters(params);
  // Genre/status/type/rating live in heterogeneous metadata JSON and
  // zero-canonical series must be hidden, so filter+sort run server-side
  // over the needed columns; client receives only the requested page.
  const rows = await prisma.komik.findMany({
    orderBy: { updatedAt: "desc" },
    select: {
      id: true, slug: true, title: true, genres: true, chapters: true, updatedAt: true,
      komikChapters: { orderBy: { createdAt: "desc" }, take: 3, select: { chapterId: true } },
      _count: { select: { komikChapters: true } },
    },
  });
  const genres = genresWithResults(rows);
  const filtered = filterSortCatalog(rows, filters);
  const total = filtered.length;
  const totalPages = pageCount(total, PAGE_SIZE);
  const canonical = canonicalPageUrl(new URL(args.request.url), "page", totalPages);
  if (canonical) throw redirect(canonical, 301);
  const page = parsePage(params.get("page"), totalPages);
  const items = filtered.slice(offsetForPage(page, PAGE_SIZE), offsetForPage(page, PAGE_SIZE) + PAGE_SIZE);
  return data(
    { items: slimItems(items), total, page, pageCount: totalPages, genreSlug: filters.genre, genres, filters },
    { headers: publicCacheHeaders(args.request) },
  );
}

export default function MangaIndex({ loaderData }: Route.ComponentProps) {
  const { items, total, page, pageCount: totalPages, genreSlug, genres, filters } = loaderData;
  const [searchParams] = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(Boolean(genreSlug || filters.q || filters.status || filters.type || filters.sort !== "latest"));
  const genreLabel = genreSlug ? genres.find((g) => g.slug === genreSlug)?.name ?? genreSlug : null;
  // Focus restoration: genre/pagination links navigate client-side and
  // the filter form is a plain GET (full reload), both dropping focus
  // to <body>. Remember the activated control in sessionStorage (the
  // only thing that survives the reload) and refocus its counterpart
  // after navigation. No stored intent = initial load = never steal.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchString = searchParams.toString();
  const rememberFocus = (intent: { key?: string; href?: string }) => {
    try { sessionStorage.setItem("ks-catalog-focus", JSON.stringify({ ...intent, t: Date.now() })); }
    catch { /* storage unavailable: focus just stays lost */ }
  };
  const onCatalogClick = (event: MouseEvent) => {
    const el = (event.target as HTMLElement).closest<HTMLElement>("a,button");
    if (!el) return;
    // Clicking the already-active pill/page triggers no navigation;
    // storing intent then would hijack the next unrelated navigation.
    if (el instanceof HTMLAnchorElement) {
      const url = new URL(el.href);
      const sameParams = url.pathname === "/manga"
        && [...url.searchParams].sort().join() === [...searchParams].sort().join();
      if (sameParams) return;
    }
    if (el.dataset.focusKey) rememberFocus({ key: el.dataset.focusKey });
    else if (el instanceof HTMLAnchorElement) {
      const url = new URL(el.href);
      if (url.pathname === "/manga") rememberFocus({ href: `${url.pathname}${url.search}` });
    }
  };
  const onCatalogSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    const submitter = (event.nativeEvent as globalThis.SubmitEvent).submitter;
    const inQuery = document.activeElement?.getAttribute("data-focus-key") === "catalog-q";
    rememberFocus({ key: inQuery ? "catalog-q" : submitter?.dataset.focusKey ?? "catalog-q" });
  };
  useEffect(() => {
    let intent: { key?: string; href?: string; t?: number } | null = null;
    try {
      const raw = sessionStorage.getItem("ks-catalog-focus");
      if (raw) { sessionStorage.removeItem("ks-catalog-focus"); intent = JSON.parse(raw); }
    } catch { /* ignore */ }
    if (!intent || Date.now() - (intent.t ?? 0) > 10_000) return;
    const root = containerRef.current;
    if (!root) return;
    const byKey = intent.key
      ? root.querySelector<HTMLElement>(`[data-focus-key="${CSS.escape(intent.key)}"]`)
      : null;
    const byHref = !byKey && intent.href === `/manga${searchString ? `?${searchString}` : ""}`
      ? [...root.querySelectorAll<HTMLAnchorElement>('a[href]')]
          .find((a) => `${new URL(a.href).pathname}${new URL(a.href).search}` === intent.href)
      : null;
    const target = byKey ?? byHref;
    // A now-disabled pager (aria-disabled, still a link) or a vanished
    // control (Reset) falls back to the results heading.
    // preventScroll: focusing the bottom pager used to yank the page
    // back down after pagination; results start at the heading.
    const isPagination = intent.key === "catalog-prev" || intent.key === "catalog-next"
      || (intent.href?.includes("page=") ?? false);
    if (isPagination) headingRef.current?.focus({ preventScroll: true });
    else if (target && target.getAttribute("aria-disabled") !== "true")
      target.focus({ preventScroll: true });
    else headingRef.current?.focus({ preventScroll: true });
    headingRef.current?.scrollIntoView({ block: "start" });
  }, [searchString]);
  return (
    <div ref={containerRef} className="ks-container py-4 sm:py-10" onClickCapture={onCatalogClick}>
      <section className="ks-panel">
      <div className="ks-section-head">
        <h1 ref={headingRef} tabIndex={-1} className="ks-h2 flex scroll-mt-20 items-center gap-3 outline-none">
          <span className="ks-section-icon" aria-hidden="true"><svg className="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" /></svg></span>
          {genreLabel ? `Genre: ${genreLabel}` : "Jelajahi manga"}
        </h1>
        <span className="rounded-full bg-purple px-3.5 py-1.5 text-xs font-bold text-white">{formatCountId(total)} judul</span>
      </div>
      <div className="mb-4 md:mb-0">
        <button type="button" aria-expanded={filtersOpen} aria-controls="catalog-filters" onClick={() => setFiltersOpen((v) => !v)} className="ks-focus flex min-h-12 w-full items-center justify-between rounded-lg border border-white/10 bg-white/[0.04] px-4 text-sm font-bold text-white md:hidden">
          Filter &amp; genre
          <span className={`text-purple-soft transition ${filtersOpen ? "rotate-180" : ""}`} aria-hidden="true">⌄</span>
        </button>
        <div id="catalog-filters" className={`${filtersOpen ? "block" : "hidden"} pt-3 md:block md:pt-0`}>
      {genres.length > 0 && (
        <div className="mb-4"><GenrePills genres={genres} limit={16} activeSlug={genreSlug} includeAll fill /></div>
      )}
      {/* key remounts the uncontrolled form when URL filters change
          (back/forward, genre chip, reset) so defaultValues resync. */}
      <form key={`${genreSlug ?? ""}|${filters.q}|${filters.sort}|${filters.status}|${filters.type}`}
        method="get" onSubmitCapture={onCatalogSubmit} className="mb-6 flex flex-wrap items-center gap-2" aria-label="Filter katalog">
        {genreSlug && <input type="hidden" name="genre" value={genreSlug} />}
        <input name="q" data-focus-key="catalog-q" defaultValue={filters.q} placeholder="Cari di katalog…" maxLength={100}
          className="ks-focus min-h-12 min-w-0 flex-1 basis-full rounded-full border border-white/10 bg-surface px-4 text-base sm:basis-48 sm:text-sm text-white placeholder:text-faint" />
        <select name="sort" defaultValue={filters.sort} aria-label="Urutkan"
          className="ks-focus min-h-12 min-w-0 flex-1 rounded-full border border-white/10 bg-surface px-3 text-base font-semibold text-white sm:flex-none sm:text-sm">
          {CATALOG_SORTS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
        </select>
        <select name="status" defaultValue={filters.status} aria-label="Status"
          className="ks-focus min-h-12 min-w-0 flex-1 rounded-full border border-white/10 bg-surface px-3 text-base font-semibold text-white sm:flex-none sm:text-sm">
          <option value="">Semua status</option>
          {CATALOG_STATUSES.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
        </select>
        <select name="type" defaultValue={filters.type} aria-label="Tipe"
          className="ks-focus min-h-12 min-w-0 flex-1 rounded-full border border-white/10 bg-surface px-3 text-base font-semibold text-white sm:flex-none sm:text-sm">
          <option value="">Semua tipe</option>
          {CATALOG_TYPES.map((t) => <option key={t} value={t.toLowerCase()}>{t}</option>)}
        </select>
        <button type="submit" data-focus-key="catalog-apply" className="ks-focus ks-btn-primary min-h-12">Terapkan</button>
        {(filters.q || filters.status || filters.type || filters.sort !== "latest" || genreSlug) && (
          <Link to="/manga" data-focus-key="catalog-reset" className="ks-focus ks-btn-ghost min-h-12">Reset</Link>
        )}
        <span className="text-sm text-muted" role="status">{formatCountId(total)} hasil</span>
      </form>
        </div>
      </div>
      <h2 className="sr-only">Hasil katalog{totalPages > 1 ? `, halaman ${page} dari ${totalPages}` : ""}</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
        {items.map((item, index) => {
          const meta = mergeMetadata(item.chapters, item.genres);
          return (
            <MangaCard
              key={item.id}
              slug={item.slug}
              title={item.title}
              cover={getCover(item.chapters)}
              latestChapter={item.latest?.slug ?? item.komikChapters[0]?.chapterId}
              latestChapterLabel={item.latest?.label}
              type={meta.type}
              rating={item.rating}
              status={meta.status}
              chapterCount={item.metaChapterCount || item._count.komikChapters || undefined}
              genres={[...extractGenres(item.genres), ...extractGenres(item.chapters)].filter((g, i, all) => all.findIndex((x) => x.slug === g.slug) === i).map((g) => g.name)}
              activeGenre={genreSlug}
              eager={index < 5}
            />
          );
        })}
      </div>
      {items.length === 0 && (
        <div className="rounded-xl border border-border bg-elevated px-6 py-20 text-center"><p className="text-lg font-bold text-muted">Tidak ada hasil</p><p className="mt-2 text-sm text-faint">
          {genreLabel ? `Tidak ada manga yang cocok dengan filter ini.` : "Belum ada manga."}</p><Link to="/manga" className="ks-focus ks-btn-primary mt-6">Jelajahi katalog</Link></div>
      )}
      {totalPages > 1 && (
        <nav className="mt-8 flex items-center justify-center gap-2" aria-label="Navigasi halaman katalog">
          <PageButton to={pageHref(searchParams, "page", page - 1)} disabled={page <= 1} focusKey="catalog-prev" label={page > 1 ? `Halaman sebelumnya, halaman ${page - 1}` : "Halaman sebelumnya tidak tersedia, sudah di halaman pertama"}>
            ← Sebelumnya
          </PageButton>
          {pageWindow(page, totalPages).map((n, i) => n === "…"
            ? <span key={`gap-${i}`} className="px-1 text-faint" aria-hidden="true">…</span>
            : <Link key={n} to={pageHref(searchParams, "page", n)} aria-label={page === n ? `Halaman ${n}, halaman saat ini` : `Halaman ${n}`}
                aria-current={page === n ? "page" : undefined}
                className={`ks-focus ks-page-btn px-0 ${page === n ? "border-purple bg-purple text-white hover:bg-purple-hover" : ""}`}>{n}</Link>)}
          <PageButton to={pageHref(searchParams, "page", page + 1)} disabled={page >= totalPages} focusKey="catalog-next" label={page < totalPages ? `Halaman berikutnya, halaman ${page + 1}` : "Halaman berikutnya tidak tersedia, sudah di halaman terakhir"}>
            Berikutnya →
          </PageButton>
        </nav>
      )}
      </section>
    </div>
  );
}

export function headers({ loaderHeaders }: { loaderHeaders: Headers }) {
  return loaderHeaders;
}
