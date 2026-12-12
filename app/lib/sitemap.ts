import { hasCanonicalChapters, type CatalogRow } from "./catalog";
import type { GenreItem } from "./manga-types";

/**
 * Sitemap URL set: home, catalog, genre listings, info pages, and manga
 * detail pages. Chapterless (zero-canonical) series are excluded — they
 * are hidden from home/catalog/search, so pointing crawlers at their
 * empty detail pages only wastes crawl budget.
 */

export type SitemapRow = CatalogRow & { slug: string; updatedAt: Date | string };
export type SitemapUrl = { loc: string; lastmod?: string };

export const SITEMAP_MAX_MANGA = 500;

export function sitemapUrls(
  rows: SitemapRow[],
  genres: GenreItem[],
  origin: string,
): SitemapUrl[] {
  const manga = rows.filter(hasCanonicalChapters).slice(0, SITEMAP_MAX_MANGA);
  return [
    { loc: `${origin}/` },
    { loc: `${origin}/manga` },
    ...genres.map((g) => ({ loc: `${origin}/manga?genre=${encodeURIComponent(g.slug)}` })),
    { loc: `${origin}/contact` },
    { loc: `${origin}/dmca` },
    { loc: `${origin}/privacy` },
    { loc: `${origin}/terms` },
    ...manga.map((item) => ({
      loc: `${origin}/manga/${encodeURIComponent(item.slug)}`,
      lastmod: new Date(item.updatedAt).toISOString().slice(0, 10),
    })),
  ];
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function sitemapXml(urls: SitemapUrl[]): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(
      (entry) =>
        `  <url><loc>${escapeXml(entry.loc)}</loc>${entry.lastmod ? `<lastmod>${entry.lastmod}</lastmod>` : ""}</url>`,
    ),
    "</urlset>",
    "",
  ].join("\n");
}
