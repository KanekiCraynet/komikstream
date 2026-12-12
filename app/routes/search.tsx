import { Link, useSearchParams } from "react-router";
import type { Route } from "./+types/search";
import { prisma } from "~/lib/db.server";
import { normalizeSearchQuery } from "~/lib/search-query";
import { offsetForPage, pageCount, pageHref, parsePage } from "~/lib/pagination";
import { createRateLimiter, getClientIp } from "~/lib/rate-limit.server";

const searchLimiter = createRateLimiter({ limit: 30, windowMs: 60_000 });

export function meta() {
  return [{ title: "Cari manga — KomikStream" }];
}

const PAGE_SIZE = 20;

export async function loader({ request }: Route.LoaderArgs) {
  if (!searchLimiter.check(getClientIp(request)).allowed) throw new Response("Terlalu banyak permintaan", { status: 429 });
  const params = new URL(request.url).searchParams;
  const { query: q, tooShort } = normalizeSearchQuery(params.get("q"));
  // Under 2 chars (or empty): no DB query at all — empty result + a clear
  // message in the UI. Title-only search is the pre-existing scope.
  if (!q || tooShort) {
    return { q, results: [], total: 0, page: 1, pageCount: 0, tooShort };
  }
  // `where` is written inline in both queries (the repo's usual pattern)
  // so Prisma's contextual typing keeps `mode` a QueryMode.
  // Count first so ?page= can be clamped before the page is fetched.
  const total = await prisma.komik.count({
    where: { title: { contains: q, mode: "insensitive" } },
  });
  const totalPages = pageCount(total, PAGE_SIZE);
  const page = parsePage(params.get("page"), totalPages);
  const results = await prisma.komik.findMany({
    where: { title: { contains: q, mode: "insensitive" } },
    orderBy: { updatedAt: "desc" },
    skip: offsetForPage(page, PAGE_SIZE),
    take: PAGE_SIZE,
  });
  return { q, results, total, page, pageCount: totalPages, tooShort: false };
}

export default function SearchPage({ loaderData }: Route.ComponentProps) {
  const { q, results, total, page, pageCount: totalPages, tooShort } = loaderData;
  const [searchParams] = useSearchParams();
  return (
    <div className="ks-container py-10 sm:py-14">
      <p className="ks-eyebrow">Pencarian</p><h1 className="mb-8 mt-2 text-4xl font-black tracking-tight sm:text-5xl">{q ? `Hasil untuk “${q}”` : "Cari manga"}</h1><form className="mb-10 flex max-w-2xl gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="Cari manga…"
          maxLength={100}
          className="ks-focus min-h-12 min-w-0 flex-1 rounded-full border border-white/10 bg-surface px-5 text-sm text-white placeholder:text-white/35"
        />
        <button
          type="submit"
          className="ks-focus ks-btn-primary shrink-0"
        >
          Cari
        </button>
      </form>

      {tooShort && (
        <p className="ks-surface rounded-3xl py-16 text-center text-sm text-white/50">
          Pencarian minimal 2 karakter.
        </p>
      )}

      {!tooShort && q && results.length === 0 && (
        <p className="ks-surface rounded-3xl py-16 text-center text-sm text-white/50">
          Tidak ditemukan &quot;{q}&quot;.
        </p>
      )}

      {!tooShort && q && total > 0 && (
        <p className="mb-4 text-sm text-gray-500">
          {total} hasil untuk &quot;{q}&quot;
          {totalPages > 1 ? ` — halaman ${page} dari ${totalPages}` : ""}
        </p>
      )}

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
        {results.map((m) => (
          <Link
            key={m.id}
            to={`/manga/${m.slug}`}
            className="ks-focus group rounded-2xl border border-white/[0.07] bg-surface p-5 transition hover:-translate-y-0.5 hover:border-purple/50"
          >
            <h2 className="line-clamp-2 text-base font-bold leading-6 transition group-hover:text-purple-soft">{m.title}</h2>
          </Link>
        ))}
      </div>

      {totalPages > 1 && (
        <nav className="mt-8 flex items-center justify-center gap-2" aria-label="Pagination">
          <Link
            to={pageHref(searchParams, "page", page - 1)}
            aria-disabled={page <= 1}
            className={`rounded-md bg-white/10 px-3 py-2 text-sm font-bold ${page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-white/20"}`}
          >
            ← Sebelumnya
          </Link>
          <span className="text-sm text-white/50" aria-current="page">
            Halaman {page} dari {totalPages}
          </span>
          <Link
            to={pageHref(searchParams, "page", page + 1)}
            aria-disabled={page >= totalPages}
            className={`rounded-md bg-white/10 px-3 py-2 text-sm font-bold ${page >= totalPages ? "pointer-events-none opacity-40" : "hover:bg-white/20"}`}
          >
            Berikutnya →
          </Link>
        </nav>
      )}
    </div>
  );
}
