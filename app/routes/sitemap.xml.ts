import type { Route } from "./+types/sitemap.xml";
import { prisma } from "~/lib/db.server";
import { listGenres } from "~/lib/genres.server";
import { SITE_ORIGIN } from "~/lib/seo";

/**
 * Sitemap: home, /manga, and the 500 most recently updated manga.
 * Explicit static route in routes.ts — it outranks the dynamic
 * `:chapterId` route (static segments beat dynamic ones in React Router
 * matching; declaration order is only a tie-breaker), so /sitemap.xml is
 * never treated as a chapter id.
 */

const MAX_URLS = 500;

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export async function loader(_args: Route.LoaderArgs) {
  // Canonical origin, not request host: preview/www duplicates must not
  // leak into the sitemap submitted to search engines.
  const origin = SITE_ORIGIN;
  const manga = await prisma.komik.findMany({
    select: { slug: true, updatedAt: true },
    orderBy: { updatedAt: "desc" },
    take: MAX_URLS,
  });
  const genres = await listGenres();
  const urls: { loc: string; lastmod?: string }[] = [
    { loc: `${origin}/` },
    { loc: `${origin}/manga` },
    ...genres.map((g) => ({ loc: `${origin}/manga?genre=${encodeURIComponent(g.slug)}` })),
    { loc: `${origin}/contact` },
    { loc: `${origin}/dmca` },
    { loc: `${origin}/privacy` },
    { loc: `${origin}/terms` },
    ...manga.map((item) => ({
      loc: `${origin}/manga/${encodeURIComponent(item.slug)}`,
      lastmod: item.updatedAt.toISOString().slice(0, 10),
    })),
  ];
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(
      (entry) =>
        `  <url><loc>${escapeXml(entry.loc)}</loc>${entry.lastmod ? `<lastmod>${entry.lastmod}</lastmod>` : ""}</url>`,
    ),
    "</urlset>",
    "",
  ].join("\n");
  return new Response(body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
