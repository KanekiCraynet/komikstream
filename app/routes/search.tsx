import { data, Link, redirect, useSearchParams } from "react-router";
import { publicCacheHeaders } from "~/lib/cache-headers";
import type { Route } from "./+types/search";
import { prisma } from "~/lib/db.server";
import { normalizeSearchQuery, searchRank } from "~/lib/search-query";
import { formatCountId } from "~/lib/format";
import { canonicalPageUrl, offsetForPage, pageCount, pageHref, parsePage } from "~/lib/pagination";
import PageButton from "~/components/PageButton";
import { createRateLimiter, getClientIp } from "~/lib/rate-limit.server";
import MangaCard from "~/components/MangaCard";
import { getCover } from "~/lib/manga-card-helpers";
import { extractGenres, mergeMetadata, latestChapterMeta, ratingOf, slimMetadata } from "~/lib/manga-types";
import { seoMeta } from "~/lib/seo";
import { hasCanonicalChapters } from "~/lib/catalog";

const searchLimiter = createRateLimiter({ limit: 30, windowMs: 60_000 });

export function meta() {
  return seoMeta({ title: "Cari manga — KuroManga", noindex: true });
}

const PAGE_SIZE = 20;

export async function loader({ request }: Route.LoaderArgs) {
  if (!searchLimiter.check(getClientIp(request)).allowed) throw new Response("Terlalu banyak permintaan", { status: 429 });
  const params = new URL(request.url).searchParams;
  const { query: q, tooShort } = normalizeSearchQuery(params.get("q"));
  // Under 2 chars (or empty): no DB query at all — empty result + a clear
  // message in the UI. Title-only search is the pre-existing scope.
  if (!q || tooShort) {
    const canonical = canonicalPageUrl(new URL(request.url), "page", 0);
    if (canonical) throw redirect(canonical, 301);
    return { q, results: [], total: 0, page: 1, pageCount: 0, tooShort };
  }
  // Catalog is ~100 titles: scan in memory so genre/author/artist match
  // exactly like the suggestion dialog promises. Title hits rank first.
  const rows = (await prisma.komik.findMany({
    orderBy: { updatedAt: "desc" },
    take: 500,
    select: {
      id: true, slug: true, title: true, genres: true, chapters: true,
      komikChapters: { orderBy: { createdAt: "desc" }, take: 3, select: { chapterId: true } },
      _count: { select: { komikChapters: true } },
    },
  })).filter(hasCanonicalChapters);
  const matches = rows
    .map((row) => {
      const meta = mergeMetadata(row.chapters, row.genres);
      const genres = [
        ...extractGenres(row.genres).flatMap((g) => [g.name, g.slug]),
        ...(meta.genres ?? []).flatMap((g) => [g.title, g.name, g.slug].filter((v): v is string => Boolean(v))),
      ];
      return { row, rank: searchRank({ title: row.title, otherTitle: meta.searchAlt ?? meta.otherTitle, author: meta.author, artist: meta.artist, genres }, q) };
    })
    .filter((entry) => entry.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.row.title.localeCompare(b.row.title, "id") || a.row.slug.localeCompare(b.row.slug))
    .map((entry) => entry.row);
  const total = matches.length;
  const totalPages = pageCount(total, PAGE_SIZE);
  const canonical = canonicalPageUrl(new URL(request.url), "page", totalPages);
  if (canonical) throw redirect(canonical, 301);
  const page = parsePage(params.get("page"), totalPages);
  const results = matches.slice(offsetForPage(page, PAGE_SIZE), offsetForPage(page, PAGE_SIZE) + PAGE_SIZE);
  return data({ q, total, page, pageCount: totalPages, tooShort: false,
    results: results.map((r) => ({ ...r, rating: ratingOf(r.chapters, r.genres), metaChapterCount: latestChapterMeta(r.chapters, r.genres)?.count ?? 0, latest: latestChapterMeta(r.chapters, r.genres),
      chapters: slimMetadata(r.chapters, 1), genres: slimMetadata(r.genres, 1) })) }, { headers: publicCacheHeaders(request) });
}

export default function SearchPage({ loaderData }: Route.ComponentProps) {
  const { q, results, total, page, pageCount: totalPages, tooShort } = loaderData;
  const [searchParams] = useSearchParams();
  return (
    <div className="ks-container py-10 sm:py-14"><div className="ks-panel">
      <p className="ks-eyebrow">Pencarian</p><h1 className="ks-h1 mb-8 mt-2">{q ? `Hasil untuk “${q}”` : "Cari manga"}</h1><form className="mb-10 flex max-w-2xl gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="Cari judul, judul lain, penulis, genre…"
          maxLength={100}
          className="ks-focus min-h-12 min-w-0 flex-1 rounded-full border border-white/10 bg-surface px-5 text-base text-white placeholder:text-faint"
        />
        <button
          type="submit"
          className="ks-focus ks-btn-primary shrink-0"
        >
          Cari
        </button>
      </form>

      {(tooShort || !q || results.length === 0) && (
        <div className="ks-surface rounded-3xl px-6 py-16 text-center">
          <p className="text-sm text-muted">
            {tooShort ? "Pencarian minimal 2 karakter." : q ? `Tidak ada hasil untuk “${q}”. Coba kata kunci lain.` : "Ketik judul manga, manhwa, atau manhua untuk mulai mencari."}
          </p>
          <Link to="/manga" className="ks-focus ks-btn-primary mt-6">Jelajahi katalog</Link>
        </div>
      )}

      {!tooShort && q && total > 0 && (
        <p className="mb-4 text-sm text-muted">
          {formatCountId(total)} hasil
          {totalPages > 1 ? ` — halaman ${page} dari ${totalPages}` : ""}
        </p>
      )}

      <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
        {results.map((m, index) => {
          const meta = mergeMetadata(m.chapters, m.genres);
          return (
            <MangaCard
              key={m.id}
              slug={m.slug}
              title={m.title}
              cover={getCover(m.chapters)}
              latestChapter={m.latest?.slug ?? m.komikChapters[0]?.chapterId}
              latestChapterLabel={m.latest?.label}
              type={meta.type}
              rating={m.rating}
              status={meta.status}
              chapterCount={m.metaChapterCount || m._count.komikChapters || undefined}
              genres={[...extractGenres(m.genres), ...extractGenres(m.chapters)].filter((g, i, all) => all.findIndex((x) => x.slug === g.slug) === i).map((g) => g.name)}
              activeGenre={q}
              eager={index < 6}
            />
          );
        })}
      </div>

      {totalPages > 1 && (
        <nav className="mt-8 flex items-center justify-center gap-2" aria-label="Navigasi halaman hasil pencarian">
          <PageButton to={pageHref(searchParams, "page", page - 1)} disabled={page <= 1} label={page > 1 ? `Halaman sebelumnya, halaman ${page - 1}` : "Halaman sebelumnya"}>
            ← Sebelumnya
          </PageButton>
          <span className="text-sm text-muted" aria-current="page">
            Halaman {page} dari {totalPages}
          </span>
          <PageButton to={pageHref(searchParams, "page", page + 1)} disabled={page >= totalPages} label={page < totalPages ? `Halaman berikutnya, halaman ${page + 1}` : "Halaman berikutnya"}>
            Berikutnya →
          </PageButton>
        </nav>
      )}
    </div></div>
  );
}

export function headers({ loaderHeaders }: { loaderHeaders: Headers }) {
  return loaderHeaders;
}
