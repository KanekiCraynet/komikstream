import { Link, useSearchParams } from "react-router";
import type { Route } from "./+types/search";
import { prisma } from "~/lib/db.server";
import { normalizeSearchQuery } from "~/lib/search-query";
import { offsetForPage, pageCount, pageHref, parsePage } from "~/lib/pagination";

export function meta() {
  return [{ title: "Cari manga — KomikStream" }];
}

const PAGE_SIZE = 20;

export async function loader({ request }: Route.LoaderArgs) {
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
    <div className="mx-auto max-w-4xl px-4 py-8">
      <form className="mb-6 flex gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="Cari manga…"
          maxLength={100}
          className="flex-1 rounded border px-4 py-2"
        />
        <button
          type="submit"
          className="rounded bg-blue-600 px-6 py-2 text-white"
        >
          Cari
        </button>
      </form>

      {tooShort && (
        <p className="py-12 text-center text-gray-500">
          Pencarian minimal 2 karakter.
        </p>
      )}

      {!tooShort && q && results.length === 0 && (
        <p className="py-12 text-center text-gray-500">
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
            className="rounded-lg border p-3 transition hover:shadow-lg"
          >
            <h2 className="line-clamp-2 text-sm font-medium">{m.title}</h2>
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
