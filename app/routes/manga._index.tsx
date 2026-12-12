import { Link, useSearchParams } from "react-router";
import type { Route } from "./+types/manga._index";
import MangaCard, { getCover, getLatestChapter } from "~/components/MangaCard";
import { prisma } from "~/lib/db.server";
import { listGenres } from "~/lib/genres.server";
import { extractGenres, hasGenre, mergeMetadata, metadataChapters, slimMetadata } from "~/lib/manga-types";
import { offsetForPage, pageCount, pageHref, parsePage } from "~/lib/pagination";

export function meta() {
  return [{ title: "Manga — KomikStream" }];
}

const PAGE_SIZE = 30;
const slimItems = <T extends { chapters: unknown; genres: unknown }>(rows: T[]) =>
  rows.map((r) => ({ ...r, metaChapterCount: metadataChapters(r.chapters, r.genres).length,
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
    return { items: slimItems(items), total, page, pageCount: totalPages, genreSlug, genres };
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
  return { items: slimItems(items), total, page, pageCount: totalPages, genreSlug, genres };
}

export default function MangaIndex({ loaderData }: Route.ComponentProps) {
  const { items, total, page, pageCount: totalPages, genreSlug, genres } = loaderData;
  const [searchParams] = useSearchParams();
  const genreLabel = genreSlug ? genres.find((g) => g.slug === genreSlug)?.name ?? genreSlug : null;
  return (
    <div className="ks-container py-10 sm:py-14">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="ks-eyebrow">Katalog</p>
          <h1 className="ks-h1 mt-2">
            {genreLabel ? `Genre: ${genreLabel}` : "Jelajahi manga"}
          </h1>
        </div>
        <span className="rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs font-bold text-white/60">{total} judul</span>
      </div>
      {genres.length > 0 && (
        <div className="relative mb-8"><nav className="flex gap-2 overflow-x-auto pb-1 pr-16 [mask-image:linear-gradient(to_right,black_calc(100%-4rem),transparent_calc(100%-2.5rem))] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Filter genre">
          <Link to="/manga" aria-current={!genreSlug ? "page" : undefined} className={`ks-focus inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-[13px] font-bold transition ${!genreSlug ? "bg-purple text-white" : "border border-white/10 bg-white/[0.04] text-white/65 hover:border-purple/50 hover:text-white"}`}>Semua</Link>
          {genres.map((genre) => (
            <Link key={genre.slug} to={`/manga?genre=${genre.slug}`} aria-current={genreSlug === genre.slug ? "page" : undefined} className={`ks-focus inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-[13px] font-bold transition ${genreSlug === genre.slug ? "bg-purple text-white" : "border border-white/10 bg-white/[0.04] text-white/65 hover:border-purple/50 hover:text-white"}`}>{genre.name}</Link>
          ))}
        </nav><span className="pointer-events-none absolute inset-y-0 right-0 flex items-center bg-gradient-to-l from-ink via-ink/85 to-transparent pl-10 pr-1 text-white/50" aria-hidden="true">›</span></div>
      )}
      <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {items.map((item, index) => {
          const meta = mergeMetadata(item.chapters, item.genres);
          return (
            <MangaCard
              key={item.id}
              slug={item.slug}
              title={item.title}
              cover={getCover(item.chapters)}
              latestChapter={getLatestChapter(item.chapters) ?? item.komikChapters[0]?.chapterId}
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
        <div className="ks-surface rounded-3xl px-6 py-20 text-center"><p className="text-lg font-bold text-white/80">Tidak ada hasil</p><p className="mt-2 text-sm text-white/45">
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
    </div>
  );
}
