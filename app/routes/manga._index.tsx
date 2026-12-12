import { data, Link, useSearchParams } from "react-router";
import { publicCacheHeaders } from "~/lib/cache-headers";
import type { Route } from "./+types/manga._index";
import MangaCard, { getCover, getLatestChapter } from "~/components/MangaCard";
import GenrePills from "~/components/GenrePills";
import { prisma } from "~/lib/db.server";
import { listGenres } from "~/lib/genres.server";
import { extractGenres, hasGenre, mergeMetadata, latestChapterMeta, metadataChapters, slimMetadata } from "~/lib/manga-types";
import { offsetForPage, pageCount, pageHref, parsePage } from "~/lib/pagination";
import { seoMeta, breadcrumbJsonLd } from "~/lib/seo";

export function meta({ data }: Route.MetaArgs) {
  const genre = data?.genreSlug
    ? data.genres.find((g) => g.slug === data.genreSlug)?.name
    : null;
  return seoMeta({
    title: genre ? `Manga Genre ${genre} — KuroManga` : "Katalog Manga — KuroManga",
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
  rows.map((r) => ({ ...r, metaChapterCount: metadataChapters(r.chapters, r.genres).length, latest: latestChapterMeta(r.chapters, r.genres),
    chapters: slimMetadata(r.chapters, 1), genres: slimMetadata(r.genres, 1) }));

export async function loader(args: Route.LoaderArgs) {
  const params = new URL(args.request.url).searchParams;
  const genreSlug = params.get("genre");
  const genres = await listGenres();

  // Only the columns the card grid needs — the full `chapters` JSON is still
  // required because cover / latest chapter come from metadata, but no other
  // row data is shipped to the client. (Select is written inline in both
  // queries, the repo's usual pattern, so Prisma's contextual typing keeps
  // "desc" a SortOrder.)
  if (genreSlug) {
    // Genre lives in heterogeneous JSON (genres column + chapter metadata),
    // so there is no faithful Prisma JSON filter for it. Filtering happens
    // here in the loader (server-side) over the needed columns only — the
    // client receives just the requested page, never the whole catalog.
    const rows = await prisma.komik.findMany({
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        slug: true,
        title: true,
        genres: true,
        chapters: true,
        komikChapters: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { chapterId: true },
        },
        _count: { select: { komikChapters: true } },
      },
    });
    const filtered = rows.filter((item) => hasGenre(item, genreSlug));
    const total = filtered.length;
    const totalPages = pageCount(total, PAGE_SIZE);
    const page = parsePage(params.get("page"), totalPages);
    const items = filtered.slice(
      offsetForPage(page, PAGE_SIZE),
      offsetForPage(page, PAGE_SIZE) + PAGE_SIZE,
    );
    return data({ items: slimItems(items), total, page, pageCount: totalPages, genreSlug, genres }, { headers: publicCacheHeaders(args.request) });
  }

  // No genre filter: true SQL pagination (skip/take + count).
  const total = await prisma.komik.count();
  const totalPages = pageCount(total, PAGE_SIZE);
  const page = parsePage(params.get("page"), totalPages);
  const items = await prisma.komik.findMany({
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      slug: true,
      title: true,
      genres: true,
      chapters: true,
      komikChapters: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { chapterId: true },
      },
      _count: { select: { komikChapters: true } },
    },
    skip: offsetForPage(page, PAGE_SIZE),
    take: PAGE_SIZE,
  });
  return data({ items: slimItems(items), total, page, pageCount: totalPages, genreSlug, genres }, { headers: publicCacheHeaders(args.request) });
}

export default function MangaIndex({ loaderData }: Route.ComponentProps) {
  const { items, total, page, pageCount: totalPages, genreSlug, genres } = loaderData;
  const [searchParams] = useSearchParams();
  const genreLabel = genreSlug ? genres.find((g) => g.slug === genreSlug)?.name ?? genreSlug : null;
  return (
    <div className="ks-container py-8 sm:py-10">
      <section className="ks-panel">
      <div className="ks-section-head">
        <h1 className="ks-section-title">
          <span className="ks-section-icon" aria-hidden="true"><svg className="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" /></svg></span>
          {genreLabel ? `Genre: ${genreLabel}` : "Jelajahi manga"}
        </h1>
        <span className="rounded-full bg-purple px-3.5 py-1.5 text-xs font-bold text-white">{total} judul</span>
      </div>
      {genres.length > 0 && (
        <div className="mb-6"><GenrePills genres={genres} limit={16} activeSlug={genreSlug} includeAll fill /></div>
      )}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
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
              rating={meta.rating}
              status={meta.status}
              chapterCount={Math.max(item._count.komikChapters, item.metaChapterCount) || undefined}
              genres={extractGenres(item.genres).map((g) => g.name)}
              eager={index < 6}
            />
          );
        })}
      </div>
      {items.length === 0 && (
        <div className="rounded-xl border border-border bg-elevated px-6 py-20 text-center"><p className="text-lg font-bold text-white/80">Tidak ada hasil</p><p className="mt-2 text-sm text-white/45">
          {genreLabel ? `Tidak ada manga dengan genre "${genreLabel}".` : "Belum ada manga."}</p><Link to="/manga" className="ks-focus ks-btn-ghost mt-6">Lihat semua katalog</Link></div>
      )}
      {totalPages > 1 && (
        <nav className="mt-8 flex items-center justify-center gap-2" aria-label="Pagination">
          <Link
            to={pageHref(searchParams, "page", page - 1)}
            aria-disabled={page <= 1}
            className={`ks-focus ks-page-btn ${page <= 1 ? "pointer-events-none opacity-40" : ""}`}
          >
            ← Sebelumnya
          </Link>
          <span className="text-sm text-white/50" aria-current="page">
            Halaman {page} dari {totalPages}
          </span>
          <Link
            to={pageHref(searchParams, "page", page + 1)}
            aria-disabled={page >= totalPages}
            className={`ks-focus ks-page-btn ${page >= totalPages ? "pointer-events-none opacity-40" : ""}`}
          >
            Berikutnya →
          </Link>
        </nav>
      )}
      </section>
    </div>
  );
}

export function headers({ loaderHeaders }: { loaderHeaders: Headers }) {
  return loaderHeaders;
}
