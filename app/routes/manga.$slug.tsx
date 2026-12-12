import { Link, redirect, useSearchParams } from "react-router";
import type { Route } from "./+types/manga.$slug";
import { prisma } from "~/lib/db.server";
import { getCover, initials } from "~/components/MangaCard";
import { extractGenres, mergeMetadata, metadataChapters } from "~/lib/manga-types";
import { chapterLabel } from "~/lib/chapter-label";
import { offsetForPage, pageCount, pageHref, parsePage } from "~/lib/pagination";

const CHAPTER_PAGE_SIZE = 30;

export async function loader({ params, request }: Route.LoaderArgs) {
  const manga =
    (await prisma.komik.findUnique({ where: { slug: params.slug } })) ??
    (await prisma.komik.findUnique({ where: { id: params.slug } }));
  if (!manga) throw new Response("Not found", { status: 404 });
  // Canonical slug redirect: old UUID/id URLs (pre-migration-6) keep working.
  if (manga.slug !== params.slug) throw redirect(`/manga/${encodeURIComponent(manga.slug)}`, 301);
  // Count first so ?chpage= can be clamped before the page is fetched.
  const dbChapters = await prisma.komikChapter.count({
    where: { komikId: manga.id },
  });
  // Metadata chapter list is ordered newest-first by the source; restored
  // DB rows share one timestamp, so prefer metadata order when present.
  const totalChapters = Math.max(
    dbChapters,
    metadataChapters(manga.chapters, manga.genres).length,
  );
  const chpageCount = pageCount(totalChapters, CHAPTER_PAGE_SIZE);
  const chpage = parsePage(
    new URL(request.url).searchParams.get("chpage"),
    chpageCount,
  );
  const [chapters, latest, oldest] = await Promise.all([
    prisma.komikChapter.findMany({
      where: { komikId: manga.id },
      orderBy: { createdAt: "desc" },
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
  const meta = metadataChapters(manga.chapters, manga.genres);
  const slimHead = (raw: unknown) => Array.isArray(raw) && typeof raw[0] === "object" && raw[0] !== null
    ? [{ ...(raw[0] as Record<string, unknown>), chapters: meta.slice(offsetForPage(chpage, CHAPTER_PAGE_SIZE), offsetForPage(chpage, CHAPTER_PAGE_SIZE) + CHAPTER_PAGE_SIZE) }]
    : raw;
  return { manga: { ...manga, chapters: slimHead(manga.chapters), genres: slimHead(manga.genres) },
    chapters, totalChapters, chpage, chpageCount,
    latestChapter: latest?.chapterId ?? meta[0]?.slug ?? null,
    firstChapterId: meta.at(-1)?.slug ?? oldest?.chapterId ?? null };
}

export function meta({ data }: Route.MetaArgs) {
  return [{ title: data ? `${data.manga.title} | Komikstream` : "Not found" }];
}

export default function MangaPage({ loaderData }: Route.ComponentProps) {
  const { manga, chapters, totalChapters, chpage, chpageCount, latestChapter, firstChapterId } = loaderData;
  const [searchParams] = useSearchParams();
  const metadata = mergeMetadata(manga.chapters, manga.genres);
  const metaChapters = metadataChapters(manga.chapters, manga.genres);
  const chapterTotal = totalChapters;
  const metaPage = metaChapters;
  const latestSlug = latestChapter ?? metaChapters[0]?.slug ?? null;
  const firstSlug = firstChapterId;
  const cover = getCover(manga.chapters);
  const apiChapters = new Map((metadata.chapters ?? []).map((chapter) => [chapter.slug, chapter]));
  const genreList = metadata.genres?.length
    ? metadata.genres.map((g) => ({ name: g.title ?? g.name ?? "", slug: g.slug ?? (g.title ?? g.name ?? "").toLowerCase().replaceAll(" ", "-") })).filter((g) => g.name && !/^chapter[-\s]*\d/i.test(g.name))
    : [...extractGenres(manga.genres), ...extractGenres(manga.chapters)]
        .filter((g, i, all) => all.findIndex((x) => x.slug === g.slug) === i);
  return (
    <main>
      <section className="relative isolate overflow-hidden">
        {cover && <img referrerPolicy="no-referrer" src={cover} alt="" aria-hidden="true" className="absolute inset-0 -z-10 h-full w-full scale-110 object-cover object-[center_20%] opacity-35 blur-2xl" />}
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-ink via-ink/80 to-ink/40" />
        <nav aria-label="Breadcrumb" className="ks-container flex flex-wrap items-center gap-x-2 pt-3 text-[13px] text-faint"><Link className="ks-focus inline-flex min-h-11 items-center rounded hover:text-white" to="/">Beranda</Link><span aria-hidden="true">/</span><Link className="ks-focus inline-flex min-h-11 items-center rounded hover:text-white" to="/manga">Katalog</Link><span aria-hidden="true">/</span><span className="line-clamp-1 min-w-0 text-white/75">{manga.title}</span></nav>
        <div className="ks-container grid grid-cols-[112px_minmax(0,1fr)] gap-x-4 gap-y-6 pb-10 pt-4 sm:grid-cols-[160px_minmax(0,1fr)] sm:gap-x-6 md:grid-cols-[220px_1fr] md:pb-12 md:pt-10 lg:grid-cols-[260px_1fr]">
          <div className="w-full self-start overflow-hidden rounded-xl border border-white/15">
            {cover ? <img referrerPolicy="no-referrer" src={cover} alt={`${manga.title} cover`} className="aspect-[3/4] w-full object-cover" /> : <div className="flex aspect-[3/4] flex-col items-center justify-center gap-2 bg-elevated" aria-hidden="true"><span className="font-display text-5xl font-extrabold text-purple-soft">{initials(manga.title)}</span><span className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/40">KomikStream</span></div>}
          </div>
          <div className="min-w-0 self-center md:self-end">
            {(metadata.type || metadata.status) && <p className="ks-eyebrow">{[metadata.type, metadata.status].filter(Boolean).join(" · ")}</p>}
            <h1 className="mt-2 font-display text-[1.625rem] font-extrabold leading-[1.15] tracking-tight sm:text-4xl lg:text-5xl">{manga.title}</h1>
            {metadata.otherTitle && <p className="mt-3 max-w-3xl text-sm leading-6 text-white/45">{metadata.otherTitle}</p>}
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-white/65">
              {metadata.rating && <span className="font-bold text-gold">★ {metadata.rating}</span>}
              {chapterTotal > 0 && <span>{chapterTotal} chapter</span>}
              {metadata.release && <span>Rilis {metadata.release}</span>}
              {metadata.reader && <span>{metadata.reader} pembaca</span>}
            </div>
          </div>
          <div className="col-span-2 min-w-0 md:col-span-1 md:col-start-2">
            {genreList.length ? <div className="flex flex-wrap gap-2">{genreList.map((genre) => <Link key={genre.slug} to={`/manga?genre=${genre.slug}`} className="ks-focus ks-chip">{genre.name}</Link>)}</div> : null}
            {metadata.synopsis ? <p className="mt-5 max-w-3xl text-[15px] leading-7 text-white/70">{metadata.synopsis}</p> : <p className="mt-5 text-sm italic text-faint">Sinopsis belum tersedia untuk judul ini.</p>}
            <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-2 text-sm text-white/55">
              {metadata.author && <div><dt className="inline text-white/35">Penulis: </dt><dd className="inline font-medium text-white/80">{metadata.author}</dd></div>}
              {metadata.artist && <div><dt className="inline text-white/35">Ilustrator: </dt><dd className="inline font-medium text-white/80">{metadata.artist}</dd></div>}
              {metadata.series && <div><dt className="inline text-white/35">Series: </dt><dd className="inline font-medium text-white/80">{metadata.series}</dd></div>}
            </dl>
            <div className="mt-7 flex flex-wrap gap-3">
              {firstSlug && latestSlug && firstSlug !== latestSlug ? <><Link to={`/${firstSlug}`} className="ks-focus ks-btn-primary"><svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>Baca dari awal</Link><Link to={`/${latestSlug}`} className="ks-focus ks-btn-ghost">Chapter terbaru</Link></> : latestSlug ? <Link to={`/${latestSlug}`} className="ks-focus ks-btn-primary"><svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>Baca sekarang</Link> : null}
              <Link to="/bookmark" className="ks-focus ks-btn-ghost">Bookmark</Link>
            </div>
          </div>
        </div>
      </section>
      <section className="ks-container py-10" aria-labelledby="chapter-heading">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div><p className="ks-eyebrow">Daftar bacaan</p><h2 id="chapter-heading" className="ks-h2 mt-1.5">Chapter</h2></div>
          {chapterTotal > 0 && <span className="text-sm text-white/45">{chapterTotal} chapter{chpageCount > 1 ? ` · halaman ${chpage} dari ${chpageCount}` : ""}</span>}
        </div>
        {metaPage.length ? (
          <ol className="overflow-hidden rounded-2xl border border-white/[0.08] bg-surface">
            {metaPage.map((chapter, index) => (
              <li key={chapter.slug} className={index > 0 ? "border-t border-white/[0.06]" : ""}>
                <Link className="ks-focus group flex min-h-14 items-center gap-3 px-4 py-3 transition hover:bg-purple/[0.08] sm:gap-4 sm:px-5" to={`/${chapter.slug}`}>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/60 transition group-hover:border-purple/60 group-hover:bg-purple group-hover:text-white">
                    <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>
                  </span>
                  <span className="min-w-0 flex-1"><strong className="block truncate text-sm font-bold capitalize text-white/90 group-hover:text-purple-soft">{chapterLabel(chapter.title ?? chapter.slug)}</strong>{(chapter.date ?? chapter.releaseTime) && <small className="mt-0.5 block text-xs text-faint">{chapter.date ?? chapter.releaseTime}</small>}</span>
                  <span className="shrink-0 text-sm text-white/30" aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ol>
        ) : chapters.length ? (
          <ol className="overflow-hidden rounded-2xl border border-white/[0.08] bg-surface">
            {chapters.map((chapter, index) => { const apiChapter = apiChapters.get(chapter.chapterId); return (
              <li key={chapter.id} className={index > 0 ? "border-t border-white/[0.06]" : ""}>
                <Link className="ks-focus group flex min-h-14 items-center gap-3 px-4 py-3 transition hover:bg-purple/[0.08] sm:gap-4 sm:px-5" to={`/${chapter.chapterId}`}>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/60 transition group-hover:border-purple/60 group-hover:bg-purple group-hover:text-white">
                    <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>
                  </span>
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate text-sm font-bold capitalize text-white/90 transition group-hover:text-purple-soft">{chapterLabel(apiChapter?.title ?? chapter.chapterId)}</strong>
                    <small className="mt-0.5 block text-xs text-faint">{apiChapter?.date ?? new Date(chapter.createdAt).toLocaleDateString("id", { day: "numeric", month: "short", year: "numeric" })}</small>
                  </span>
                  <span className="shrink-0 text-sm text-white/30 transition group-hover:translate-x-0.5 group-hover:text-purple-soft" aria-hidden="true">→</span>
                </Link>
              </li> ); })}
          </ol>
        ) : <p className="ks-surface rounded-2xl px-6 py-6 text-center text-sm text-white/50">Chapter untuk judul ini belum tersedia. Bookmark dulu, nanti muncul di sini saat rilis.</p>}
        {chpageCount > 1 && (
          <nav className="mt-8 flex items-center justify-center gap-3" aria-label="Pagination chapter">
            <Link to={pageHref(searchParams, "chpage", chpage - 1)} aria-disabled={chpage <= 1} className={`ks-focus ks-page-btn ${chpage <= 1 ? "pointer-events-none opacity-40" : ""}`}>← Sebelumnya</Link>
            <span className="text-sm text-white/50" aria-current="page">Halaman {chpage} dari {chpageCount}</span>
            <Link to={pageHref(searchParams, "chpage", chpage + 1)} aria-disabled={chpage >= chpageCount} className={`ks-focus ks-page-btn ${chpage >= chpageCount ? "pointer-events-none opacity-40" : ""}`}>Berikutnya →</Link>
          </nav>
        )}
      </section>
    </main>
  );
}
