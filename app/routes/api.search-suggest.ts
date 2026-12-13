import { prisma } from "~/lib/db.server";
import { normalizeSearchQuery } from "~/lib/search-query";
import { createRateLimiter, getClientIp } from "~/lib/rate-limit.server";
import { hasCanonicalChapters } from "~/lib/catalog";
import { extractGenres, mergeMetadata } from "~/lib/manga-types";
import { methodNotAllowed } from "~/lib/method-not-allowed";

const limiter = createRateLimiter({ limit: 60, windowMs: 60_000 });

function coverOf(chapters: unknown): string | undefined {
  if (!Array.isArray(chapters)) return undefined;
  for (const item of chapters) {
    if (typeof item !== "object" || item === null) continue;
    const obj = item as Record<string, unknown>;
    for (const key of ["cover", "coverImage", "thumbnail", "image", "poster", "coverUrl"]) {
      const v = obj[key];
      if (typeof v === "string" && v.startsWith("https://")) return v;
    }
  }
  return undefined;
}

/** Live suggestions for the search dialog: title match, max 8. */
export async function loader({ request }: { request: Request }) {
  if (!limiter.check(getClientIp(request)).allowed)
    return Response.json([], { status: 429 });
  const { query: q, tooShort } = normalizeSearchQuery(
    new URL(request.url).searchParams.get("q"),
  );
  if (!q || tooShort) return Response.json([]);
  // Catalog is ~100 titles: scan and match title/author/genre in memory
  // so the dialog placeholder ("judul, penulis, genre") is truthful.
  const needle = q.toLowerCase();
  const rows = await prisma.komik.findMany({
    orderBy: { updatedAt: "desc" },
    take: 200,
    select: { slug: true, title: true, chapters: true, genres: true,
      komikChapters: { orderBy: { createdAt: "desc" }, take: 3, select: { chapterId: true } },
      _count: { select: { komikChapters: true } } },
  }).then((r) => r.filter(hasCanonicalChapters).filter((row) => {
    if (row.title.toLowerCase().includes(needle)) return true;
    const meta = mergeMetadata(row.chapters, row.genres);
    if (meta.author?.toLowerCase().includes(needle)) return true;
    const genres = meta.genres?.map((g) => g.title ?? g.name) ?? extractGenres(row.genres).map((g) => g.name);
    return genres.some((g) => g?.toLowerCase().includes(needle));
  }).slice(0, 8));
  return Response.json(
    rows.map((r) => ({ slug: r.slug, title: r.title, cover: coverOf(r.chapters) ?? coverOf(r.genres) })),
    { headers: { "Cache-Control": "public, max-age=60" } },
  );
}

// Wrong method (POST/PUT/…): 405 + Allow instead of React Router's default.
export async function action() {
  return methodNotAllowed("GET, HEAD");
}
