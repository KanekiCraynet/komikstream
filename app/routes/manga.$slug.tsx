import { useEffect, useState } from "react";
import { publicCacheHeaders } from "~/lib/cache-headers";
import { data, Link, redirect, useSearchParams } from "react-router";
import type { Route } from "./+types/manga.$slug";
import { prisma } from "~/lib/db.server";
import { getCover, initials } from "~/lib/manga-card-helpers";
import BookmarkButton from "~/components/BookmarkButton";
import ShareButton from "~/components/ShareButton";
import { extractGenres, genreSlugify, mergeMetadata, metadataChapters, ratingOf } from "~/lib/manga-types";
import { assignChapterNumbers, canonicalChapterKey, chapterLabel, isCanonicalChapterId } from "~/lib/chapter-label";
import { canonicalPageUrl, offsetForPage, pageCount, pageHref, pageWindow, parsePage } from "~/lib/pagination";
import PageButton from "~/components/PageButton";
import { chapterMatchesQuery, dedupeChapters, relativeChapterTime } from "~/lib/catalog";
import { findSeriesResume, isCompletedProgress, listGuestHistory } from "~/lib/progress";
import { seoMeta, breadcrumbJsonLd, SITE_ORIGIN } from "~/lib/seo";
import { formatCountId, formatViewsId } from "~/lib/format";
import { displayTitle } from "~/lib/title";

const CHAPTER_PAGE_SIZE = 30;

export async function loader({ params, request }: Route.LoaderArgs) {
  const manga =
    (await prisma.komik.findUnique({ where: { slug: params.slug } })) ??
    (await prisma.komik.findUnique({ where: { id: params.slug } }));
  if (!manga) throw new Response("Not found", { status: 404 });
  // Canonical slug redirect: old UUID/id URLs (pre-migration-6) keep working.
  if (manga.slug !== params.slug) throw redirect(`/manga/${encodeURIComponent(manga.slug)}`, 301);
  // Metadata chapter list is ordered newest-first by the source; restored
  // DB rows share one timestamp, so prefer metadata order when present.
  // Duplicates (same slug, or same chapter number under a variant slug)
  // are dropped once here so list, count, pagination and search agree.
  let numberedAll = assignChapterNumbers(
    dedupeChapters(metadataChapters(manga.chapters, manga.genres)));
  if (!numberedAll.length) {
    // DB-only series: build the same unified list from canonical rows
    // (no date — row createdAt is sync time, not a release date) so
    // search/pagination/count work instead of an unfiltered DB page.
    const rows = await prisma.komikChapter.findMany({
      where: { komikId: manga.id },
      orderBy: { createdAt: "desc" },
      select: { chapterId: true },
    });
    numberedAll = assignChapterNumbers(dedupeChapters(
      rows.filter((r) => isCanonicalChapterId(r.chapterId))
        .map((r) => ({ slug: r.chapterId }))));
  }
  // Count = deduped readable entries (decimal/special chapters are
  // real chapters; capping at ceil(max number) undercounted them).
  const totalChapters = numberedAll.length;
  const chsort = new URL(request.url).searchParams.get("chsort") === "old" ? "old" : "new";
  const chpageCount = pageCount(numberedAll.length, CHAPTER_PAGE_SIZE);
  const chpage = parsePage(
    new URL(request.url).searchParams.get("chpage"),
    chpageCount,
  );
  const [chapters, latest, oldest] = await Promise.all([
    prisma.komikChapter.findMany({
      where: { komikId: manga.id },
      orderBy: [{ createdAt: chsort === "old" ? "asc" : "desc" }, { chapterId: chsort === "old" ? "asc" : "desc" }],
      skip: offsetForPage(chpage, CHAPTER_PAGE_SIZE),
      take: CHAPTER_PAGE_SIZE,
      select: { id: true, chapterId: true, createdAt: true },
    }),
    // The "latest chapter" button must stay the newest chapter even when
    // the user is on page 2+ of the list, so it is fetched separately.
    prisma.komikChapter.findFirst({
      where: { komikId: manga.id },
      orderBy: { createdAt: "desc" },
      select: { chapterId: true },
    }),
    prisma.komikChapter.findFirst({
      where: { komikId: manga.id },
      orderBy: { createdAt: "asc" },
      select: { chapterId: true },
    }),
  ]);
  const numbered = [...numberedAll].sort((a, b) => (chsort === "old" ? a.number - b.number : b.number - a.number) || a.slug.localeCompare(b.slug));
  const chq = (new URL(request.url).searchParams.get("chq") ?? "").trim().toLowerCase();
  const filtered = chq
    ? numbered.filter((c) => chapterMatchesQuery(c, chq))
    : numbered;
  const filteredPageCount = pageCount(filtered.length, CHAPTER_PAGE_SIZE);
  const canonical = canonicalPageUrl(new URL(request.url), "chpage", filteredPageCount);
  if (canonical) throw redirect(`${canonical.split("#")[0]}#chapter-section`, 301);
  const page = parsePage(new URL(request.url).searchParams.get("chpage"), filteredPageCount);
  const metaSlice = filtered.slice(offsetForPage(page, CHAPTER_PAGE_SIZE), offsetForPage(page, CHAPTER_PAGE_SIZE) + CHAPTER_PAGE_SIZE);
  const slimHead = (raw: unknown) => Array.isArray(raw) && typeof raw[0] === "object" && raw[0] !== null
    ? [{ ...(raw[0] as Record<string, unknown>), chapters: metaSlice }]
    : raw;
  return data({ manga: { ...manga, title: displayTitle(manga.title), chapters: slimHead(manga.chapters), genres: slimHead(manga.genres) },
    chapters: chapters.filter((c) => isCanonicalChapterId(c.chapterId)),
    totalChapters, latestNumber: Math.max(0, ...numberedAll.map((c) => c.number)), filteredChapters: filtered.length,
    chpage: page, chpageCount: filteredPageCount, chq, chsort,
    latestChapter: (chsort === "old" ? numbered.at(-1) : numbered[0])?.slug ?? (isCanonicalChapterId(latest?.chapterId) ? latest!.chapterId : null),
    firstChapterId: (chsort === "old" ? numbered[0] : numbered.at(-1))?.slug ?? (isCanonicalChapterId(oldest?.chapterId) ? oldest!.chapterId : null) }, { headers: publicCacheHeaders(request) });
}

export function meta({ data }: Route.MetaArgs) {
  if (!data) return seoMeta({ title: "Tidak ditemukan — KuroManga", noindex: true });
  const { manga, totalChapters } = data;
  const metadata = mergeMetadata(manga.chapters, manga.genres);
  const cover = getCover(manga.chapters);
  const rating = Number(String(ratingOf(manga.chapters, manga.genres) ?? "").replace(",", "."));
  return seoMeta({
    title: `${manga.title} — Baca ${totalChapters} Chapter | KuroManga`,
    description:
      metadata.synopsis ||
      `Baca ${manga.title} bahasa Indonesia di KuroManga. ${totalChapters} chapter tersedia, update terbaru dan reader nyaman di semua perangkat.`,
    path: `/manga/${encodeURIComponent(manga.slug)}`,
    image: cover,
    type: "book",
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "ComicSeries",
        name: manga.title,
        url: `${SITE_ORIGIN}/manga/${encodeURIComponent(manga.slug)}`,
        inLanguage: "id",
        ...(cover ? { image: cover } : {}),
        ...(metadata.synopsis ? { description: metadata.synopsis } : {}),
        ...(metadata.author ? { author: { "@type": "Person", name: metadata.author } } : {}),
        ...(metadata.genres?.length
          ? { genre: metadata.genres.map((g) => g.title ?? g.name).filter(Boolean) }
          : {}),
        numberOfIssues: totalChapters,
        ...(Number.isFinite(rating) && rating > 0
          ? { aggregateRating: { "@type": "AggregateRating", ratingValue: rating, bestRating: 10 } }
          : {}),
      },
      breadcrumbJsonLd([
        { name: "Beranda", path: "/" },
        { name: "Katalog", path: "/manga" },
        { name: manga.title, path: `/manga/${encodeURIComponent(manga.slug)}` },
      ]),
    ],
  });
}

export default function MangaPage({ loaderData }: Route.ComponentProps) {
  const { manga, chapters, totalChapters, latestNumber, filteredChapters, chpage, chpageCount, chq, chsort, latestChapter, firstChapterId } = loaderData;
  const [searchParams] = useSearchParams();
  const [showSynopsis, setShowSynopsis] = useState(false);
  const [chapterQuery, setChapterQuery] = useState(chq);
  useEffect(() => { setChapterQuery(chq); }, [chq]);
  const [resume, setResume] = useState<{ chapterId: string; label?: string } | null>(null);
  useEffect(() => {
    const hit = findSeriesResume(listGuestHistory(), manga.slug, manga.title);
    // Finished latest chapter is not a continue target.
    if (hit && !(latestChapter && canonicalChapterKey(hit.chapterId) === canonicalChapterKey(latestChapter) && isCompletedProgress(hit)))
      setResume({ chapterId: hit.chapterId, label: hit.chapterLabel });
  }, [manga.slug, manga.title, latestChapter]);
  const metadata = mergeMetadata(manga.chapters, manga.genres);
  const metaChapters = metadataChapters(manga.chapters, manga.genres);
  const chapterTotal = totalChapters;
  const metaPage = metaChapters;
  const dbPage = chapters;
  const latestSlug = latestChapter ?? metaChapters[0]?.slug ?? null;
  const firstSlug = firstChapterId;
  const cover = getCover(manga.chapters);
  const apiChapters = new Map((metadata.chapters ?? []).map((chapter) => [chapter.slug, chapter]));
  const genreList = [...extractGenres(manga.genres), ...extractGenres(manga.chapters),
    ...(metadata.genres ?? []).map((g) => ({ name: (g.title ?? g.name ?? "").trim(), slug: genreSlugify(g.title ?? g.name ?? g.slug) }))]
    .filter((g, i, all) => g.name && g.slug && !/^chapter[-\s]*\d/i.test(g.name)
      && all.findIndex((x) => x.slug === g.slug) === i);
  return (
    <div>
      <section className="relative isolate overflow-hidden bg-ink">
        {cover && <img referrerPolicy="no-referrer" src={cover} alt="" aria-hidden="true" className="absolute inset-0 -z-10 h-full w-full scale-110 object-cover object-[center_20%] opacity-20 blur-2xl" />}
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-ink via-ink/90 to-ink/60" />
        <nav aria-label="Breadcrumb" className="ks-container flex flex-wrap items-center gap-x-2 pt-3 text-meta text-faint"><Link className="ks-focus inline-flex min-h-12 items-center rounded hover:text-white" to="/">Beranda</Link><span aria-hidden="true">/</span><Link className="ks-focus inline-flex min-h-12 items-center rounded hover:text-white" to="/manga">Katalog</Link><span aria-hidden="true">/</span><span className="line-clamp-1 min-w-0 text-muted">{manga.title}</span></nav>
        <div className="ks-container grid grid-cols-[104px_minmax(0,1fr)] gap-x-3.5 gap-y-5 pb-7 pt-1 min-[400px]:grid-cols-[120px_minmax(0,1fr)] sm:gap-x-6 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-x-6 md:grid-cols-[240px_minmax(0,1fr)] md:pb-10 md:pt-4">
          <div className="w-full self-start rounded-xl border border-border bg-surface/90 p-2 backdrop-blur sm:p-3 md:row-span-2">
            <div className="overflow-hidden rounded-lg">
              {cover ? <img referrerPolicy="no-referrer" src={cover} alt={`${manga.title} cover`} className="aspect-[3/4] w-full bg-white/[0.07] object-cover" /> : <div className="flex aspect-[3/4] flex-col items-center justify-center gap-2 bg-elevated" aria-hidden="true"><span className="font-display text-5xl font-extrabold text-purple-soft">{initials(manga.title)}</span><span className="text-micro font-bold uppercase tracking-[0.2em] text-faint">KuroManga</span></div>}
            </div>
            <dl className="mt-3 space-y-2 text-xs sm:text-meta">
              {ratingOf(manga.chapters, manga.genres) && <div className="flex justify-between gap-2"><dt className="text-faint">Rating</dt><dd className="font-bold text-gold">★ {ratingOf(manga.chapters, manga.genres)}</dd></div>}
              {chapterTotal > 0 && <div className="flex justify-between gap-2"><dt className="text-faint">Chapter</dt><dd className="font-semibold text-white">{formatCountId(chapterTotal)}</dd></div>}
              {metadata.status && <div className="flex justify-between gap-2"><dt className="text-faint">Status</dt><dd className="font-semibold text-white">{metadata.status}</dd></div>}
              {metadata.type && <div className="flex justify-between gap-2"><dt className="text-faint">Tipe</dt><dd className="font-semibold text-white">{metadata.type}</dd></div>}
              {metadata.author && <div className="flex justify-between gap-2"><dt className="shrink-0 text-faint">Penulis</dt><dd className="min-w-0 break-words text-right font-semibold text-white">{metadata.author}</dd></div>}
              {metadata.artist && <div className="flex justify-between gap-2"><dt className="shrink-0 text-faint">Ilustrator</dt><dd className="min-w-0 break-words text-right font-semibold text-white">{metadata.artist}</dd></div>}
              {metadata.release && <div className="flex justify-between gap-2"><dt className="text-faint">Rilis</dt><dd className="font-semibold text-white">{metadata.release}</dd></div>}
            </dl>
          </div>
          <div className="min-w-0 self-start">
            {(metadata.type || metadata.status) && <p className="ks-eyebrow">{[metadata.type, metadata.status].filter(Boolean).join(" · ")}</p>}
            <h1 className="mt-1.5 font-display text-2xl font-extrabold leading-[1.18] tracking-[-0.01em] min-[400px]:text-3xl tracking-tight sm:text-4xl lg:text-5xl">{manga.title}</h1>
            {metadata.otherTitle && <p className="mt-3 line-clamp-1 max-w-3xl text-sm leading-6 text-faint" title={metadata.otherTitle}>{metadata.otherTitle}</p>}
            {formatViewsId(metadata.reader) && <p className="mt-4 text-sm text-muted">{formatViewsId(metadata.reader)} pembaca</p>}
          </div>
          <div className="col-span-2 min-w-0 md:col-span-1 md:col-start-2">
            {genreList.length ? <div className="flex flex-wrap gap-2">{genreList.map((genre) => <Link key={genre.slug} to={`/manga?genre=${genre.slug}`} className="ks-focus ks-chip">{genre.name}</Link>)}</div> : null}
            {metadata.synopsis ? <><p className="mt-5 max-w-3xl text-body leading-7 text-muted">{showSynopsis || metadata.synopsis.length <= 280 ? metadata.synopsis : `${metadata.synopsis.slice(0, 280).replace(/\s+\S*$/, "")}…`}</p>{metadata.synopsis.length > 220 && <button type="button" onClick={() => setShowSynopsis((v) => !v)} aria-expanded={showSynopsis} className="ks-focus mt-1 inline-flex min-h-12 items-center text-sm font-semibold text-purple-soft hover:text-white">{showSynopsis ? "Sembunyikan" : "Baca selengkapnya"}</button>}</> : <p className="mt-5 text-sm italic text-faint">Sinopsis belum tersedia untuk judul ini.</p>}
            <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-2 text-sm text-muted">
              {metadata.series && <div><dt className="inline text-faint">Seri: </dt><dd className="inline font-medium text-muted">{metadata.series}</dd></div>}
            </dl>
            <div className="mt-5 grid grid-cols-2 gap-2.5 sm:mt-7 sm:flex sm:flex-wrap sm:gap-3">
              {resume ? <><Link to={`/${resume.chapterId}`} className="ks-focus ks-btn-primary col-span-2 w-full sm:w-auto"><svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>Lanjut {resume.label ?? "membaca"}</Link>{firstSlug && firstSlug !== resume.chapterId && <Link to={`/${firstSlug}`} className="ks-focus inline-flex min-h-12 items-center justify-center rounded-lg px-3 text-sm font-semibold text-purple-soft underline-offset-4 hover:underline">Baca dari awal</Link>}</> : firstSlug && latestSlug && firstSlug !== latestSlug ? <><Link to={`/${firstSlug}`} className="ks-focus ks-btn-primary col-span-2 w-full sm:w-auto"><svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>Baca dari awal</Link><Link to={`/${latestSlug}`} className="ks-focus inline-flex min-h-12 items-center justify-center rounded-lg px-3 text-sm font-semibold text-purple-soft underline-offset-4 hover:underline">Chapter terbaru</Link></> : latestSlug ? <Link to={`/${latestSlug}`} className="ks-focus ks-btn-primary col-span-2 w-full sm:w-auto"><svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>Baca sekarang</Link> : null}
              <BookmarkButton slug={manga.slug} title={manga.title} cover={cover} chapterLabel={latestSlug ? chapterLabel(latestSlug) : undefined} variant="detail" />
              <ShareButton title={manga.title} url={`${SITE_ORIGIN}/manga/${encodeURIComponent(manga.slug)}`} />
            </div>
          </div>
        </div>
      </section>
      <section id="chapter-section" className="ks-container scroll-mt-20 py-5 sm:py-8" aria-labelledby="chapter-heading">
       <div className="ks-panel">
        <div className="ks-section-head flex-wrap">
          <h2 id="chapter-heading" className="ks-section-title"><span className="ks-section-icon" aria-hidden="true"><svg className="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" /></svg></span>Chapter</h2>
          {chapterTotal > 0 && <span className="rounded-full bg-purple px-3 py-1 text-xs font-bold text-white">{chq ? `${formatCountId(filteredChapters)} hasil` : `${formatCountId(chapterTotal)} chapter${latestNumber && latestNumber !== chapterTotal ? ` · terakhir Ch. ${String(latestNumber).replace(".", ",")}` : ""}`}{chpageCount > 1 ? ` · ${chpage}/${chpageCount}` : ""}</span>}
        </div>
        <form method="get" className="mb-4 flex items-center gap-2 rounded-lg border border-border bg-ink/50 px-3.5 focus-within:border-purple">
          <svg className="h-4 w-4 shrink-0 text-faint" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><circle cx="11" cy="11" r="7" /><path strokeLinecap="round" d="m20 20-3.5-3.5" /></svg>
          {chsort === "old" && <input type="hidden" name="chsort" value="old" />}
          <input type="search" name="chq" value={chapterQuery} onChange={(e) => setChapterQuery(e.target.value)} placeholder={`Cari chapter…${latestSlug ? ` (mis. ${latestSlug.match(/chapter-(\d+(?:\.\d+)?)/i)?.[1] ?? ""})` : ""}`} aria-label="Cari chapter" className="min-h-12 min-w-0 flex-1 bg-transparent text-base text-white outline-none placeholder:text-faint" />
          <button type="submit" className="ks-focus inline-flex min-h-12 shrink-0 items-center px-2 text-sm font-semibold text-purple-soft hover:text-white">Cari</button>
        </form>
        <div className="mb-4 flex gap-1 rounded-full border border-white/10 bg-white/[0.04] p-1 w-fit" role="group" aria-label="Urutkan chapter">
          {([["new","Terbaru"],["old","Terlama"]] as const).map(([value,label]) => {
            const next = new URLSearchParams(searchParams);
            if (value === "old") next.set("chsort","old"); else next.delete("chsort");
            next.delete("chpage");
            return <Link key={value} to={`?${next.toString()}`} aria-current={chsort===value ? "true" : undefined} className={`ks-focus inline-flex min-h-12 items-center rounded-full px-4 text-xs font-bold transition ${chsort===value ? "bg-purple text-white" : "text-muted hover:bg-white/10 hover:text-white"}`}>{label}</Link>;
          })}
          {chq && <Link to={chsort === "old" ? "?chsort=old" : "?"} className="ks-focus inline-flex min-h-12 items-center rounded-full px-3 text-xs font-bold text-purple-soft hover:text-white">Hapus pencarian ×</Link>}
        </div>
        {metaPage.length ? (
          <ol className="overflow-hidden rounded-xl border border-border bg-ink/30">
            {metaPage.map((chapter, index) => (
              <li key={chapter.slug} className={index > 0 ? "border-t border-border/60" : ""}>
                <Link className="ks-focus group flex h-16 items-center gap-3 px-3 sm:px-4 transition hover:bg-purple/[0.08] sm:gap-4 sm:px-5" to={`/${chapter.slug}`}>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-faint transition group-hover:border-purple/60 group-hover:bg-purple group-hover:text-white">
                    <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>
                  </span>
                  <span className="min-w-0 flex-1"><strong className="block truncate text-sm font-bold capitalize text-white group-hover:text-purple-soft">{chapterLabel([chapter.title, chapter.slug], chapter.number ?? "Chapter terbaru")}</strong>{(() => { const label = relativeChapterTime(chapter.date ?? chapter.releaseTime).label; return label ? <small className="mt-0.5 block text-xs text-faint">{label}</small> : null; })()}</span>
                  <span className="shrink-0 text-sm text-faint" aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ol>
        ) : !chq && dbPage.length ? (
          <ol className="overflow-hidden rounded-xl border border-border bg-ink/30">
            {dbPage.map((chapter, index) => { const apiChapter = apiChapters.get(chapter.chapterId); return (
              <li key={chapter.id} className={index > 0 ? "border-t border-border/60" : ""}>
                <Link className="ks-focus group flex h-16 items-center gap-3 px-3 sm:px-4 transition hover:bg-purple/[0.08] sm:gap-4 sm:px-5" to={`/${chapter.chapterId}`}>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-faint transition group-hover:border-purple/60 group-hover:bg-purple group-hover:text-white">
                    <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>
                  </span>
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate text-sm font-bold capitalize text-white transition group-hover:text-purple-soft">{chapterLabel([apiChapter?.title, chapter.chapterId], apiChapter?.number ?? "Chapter terbaru")}</strong>
                    {(() => { const label = relativeChapterTime(apiChapter?.date ?? apiChapter?.releaseTime).label; return label ? <small className="mt-0.5 block text-xs text-faint">{label}</small> : null; })()}
                  </span>
                  <span className="shrink-0 text-sm text-faint transition group-hover:translate-x-0.5 group-hover:text-purple-soft" aria-hidden="true">→</span>
                </Link>
              </li> ); })}
          </ol>
        ) : chq ? <div className="rounded-xl border border-border bg-ink/30 px-6 py-10 text-center"><p className="text-sm font-bold text-white">Tidak ada chapter yang cocok dengan “{chq}”</p><p className="mt-2 text-sm text-muted">Coba nomor chapter lain, atau hapus pencarian untuk melihat semua chapter.</p><Link to={chsort === "old" ? "?chsort=old" : "?"} className="ks-focus ks-btn-primary mt-5">Hapus pencarian</Link></div>
        : <div className="rounded-xl border border-border bg-ink/30 px-6 py-10 text-center"><p className="text-sm text-muted">Chapter untuk judul ini belum tersedia. Bookmark dulu, nanti muncul di sini saat rilis.</p><Link to="/manga" className="ks-focus ks-btn-primary mt-5">Jelajahi katalog</Link></div>}
        {chpageCount > 1 && (
          <nav className="mt-8 flex flex-wrap items-center justify-center gap-2 sm:gap-3" aria-label="Navigasi halaman daftar chapter">
            <PageButton to={`${pageHref(searchParams, "chpage", chpage - 1)}#chapter-section`} disabled={chpage <= 1} label="Halaman chapter sebelumnya"><span aria-hidden="true">←</span><span className="hidden min-[420px]:inline"> Sebelumnya</span></PageButton>
            {pageWindow(chpage, chpageCount).map((n, i) => n === "…"
              ? <span key={`gap-${i}`} className="px-1 text-faint" aria-hidden="true">…</span>
              : <Link key={n} to={`${pageHref(searchParams, "chpage", n)}#chapter-section`} aria-label={`Halaman ${n}`}
                  aria-current={chpage === n ? "page" : undefined}
                  className={`ks-focus ks-page-btn px-0 ${chpage === n ? "border-purple bg-purple text-white hover:bg-purple-hover" : ""}`}>{n}</Link>)}
            <PageButton to={`${pageHref(searchParams, "chpage", chpage + 1)}#chapter-section`} disabled={chpage >= chpageCount} label="Halaman chapter berikutnya"><span className="hidden min-[420px]:inline">Berikutnya </span><span aria-hidden="true">→</span></PageButton>
          </nav>
        )}
       </div>
      </section>
    </div>
  );
}

export function headers({ loaderHeaders }: { loaderHeaders: Headers }) {
  return loaderHeaders;
}
