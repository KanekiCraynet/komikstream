import { Link, useSearchParams } from "react-router";
import type { Route } from "./+types/manga._index";
import MangaCard, { getCover, getLatestChapter } from "~/components/MangaCard";
import { prisma } from "~/lib/db.server";
import { listGenres } from "~/lib/genres.server";
import { hasGenre } from "~/lib/manga-types";
import { offsetForPage, pageCount, pageHref, parsePage } from "~/lib/pagination";

export function meta() {
  return [{ title: "Manga — KomikStream" }];
}

const PAGE_SIZE = 30;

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
    return { items, total, page, pageCount: totalPages, genreSlug, genres };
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
    },
    skip: offsetForPage(page, PAGE_SIZE),
    take: PAGE_SIZE,
  });
  return { items, total, page, pageCount: totalPages, genreSlug, genres };
}

export default function MangaIndex({ loaderData }: Route.ComponentProps) {
  const { items, total, page, pageCount: totalPages, genreSlug, genres } = loaderData;
  const [searchParams] = useSearchParams();
  const genreLabel = genreSlug ? genres.find((g) => g.slug === genreSlug)?.name ?? genreSlug : null;
  return (
    <div className="ks-container py-10">
      <div className="mb-8 flex items-end justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-purple-soft">Katalog</p>
          <h1 className="mt-1 text-3xl font-black tracking-tight">
            {genreLabel ? `Genre: ${genreLabel}` : "Jelajahi manga"}
          </h1>
        </div>
        <span className="text-sm text-white/40">{total} judul</span>
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {items.map((item) => (
          <MangaCard
            key={item.id}
            slug={item.slug}
            title={item.title}
            cover={getCover(item.chapters)}
            latestChapter={getLatestChapter(item.chapters) ?? item.komikChapters[0]?.chapterId}
          />
        ))}
      </div>
      {items.length === 0 && (
        <p className="ks-surface rounded-2xl py-16 text-center text-white/50">
          {genreLabel ? `Tidak ada manga dengan genre "${genreLabel}".` : "Belum ada manga."}
        </p>
      )}
      {totalPages > 1 && (
        <nav className="mt-8 flex items-center justify-center gap-2" aria-label="Pagination">
          <Link
            to={pageHref(searchParams, "page", page - 1)}
            aria-disabled={page <= 1}
            className={`rounded-md bg-white/10 px-3 py-2 text-sm font-bold ${page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-white/20"}`}
          >
            ← Prev
          </Link>
          <span className="text-sm text-white/50" aria-current="page">
            Halaman {page} dari {totalPages}
          </span>
          <Link
            to={pageHref(searchParams, "page", page + 1)}
            aria-disabled={page >= totalPages}
            className={`rounded-md bg-white/10 px-3 py-2 text-sm font-bold ${page >= totalPages ? "pointer-events-none opacity-40" : "hover:bg-white/20"}`}
          >
            Next →
          </Link>
        </nav>
      )}
    </div>
  );
}
