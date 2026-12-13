import type { Route } from "./+types/sitemap.xml";
import { cdnCacheHeaders } from "~/lib/cache-headers";
import { prisma } from "~/lib/db.server";
import { listGenres } from "~/lib/genres.server";
import { SITE_ORIGIN } from "~/lib/seo";
import { sitemapUrls, sitemapXml } from "~/lib/sitemap";

/**
 * Sitemap: home, /manga, genres, info pages, and manga with chapters
 * (chapterless series excluded, see lib/sitemap). Explicit static route
 * in routes.ts — it outranks the dynamic `:chapterId` route (static
 * segments beat dynamic ones in React Router matching; declaration order
 * is only a tie-breaker), so /sitemap.xml is never treated as a chapter id.
 */

export async function loader(_args: Route.LoaderArgs) {
  // Canonical origin, not request host: preview/www duplicates must not
  // leak into the sitemap submitted to search engines.
  const [rows, genres] = await Promise.all([
    prisma.komik.findMany({
      // Same columns the catalog uses to decide canonical chapters;
      // filtering happens in sitemapUrls so the cap counts readable
      // series only.
      select: {
        slug: true, title: true, genres: true, chapters: true, updatedAt: true,
        komikChapters: { take: 1, select: { chapterId: true } },
        _count: { select: { komikChapters: true } },
      },
      orderBy: { updatedAt: "desc" },
    }),
    listGenres(),
  ]);
  return new Response(sitemapXml(sitemapUrls(rows, genres, SITE_ORIGIN)), {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
      ...cdnCacheHeaders("public, s-maxage=3600"),
    },
  });
}
