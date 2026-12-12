import { prisma } from "~/lib/db.server";
import { extractGenres, type GenreItem } from "~/lib/manga-types";

// 5-minute in-process cache + single-flight; genre list changes only on seed.
const TTL_MS = 5 * 60 * 1000;
let cache: { at: number; items: GenreItem[] } | null = null;
let inflight: Promise<GenreItem[]> | null = null;

export async function listGenres(): Promise<GenreItem[]> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.items;
  inflight ??= (async () => {
    try {
      // Only the genre subfields, not the full chapters JSON (chapter lists).
      const rows = await prisma.$queryRaw<{ genres: unknown; metaGenres: unknown }[]>`
        SELECT "genres", "chapters" -> 0 -> 'genres' AS "metaGenres" FROM "Komik"`;
      const merged = new Map<string, string>();
      for (const row of rows) {
        for (const g of extractGenres(row.genres)) if (!merged.has(g.name)) merged.set(g.name, g.slug);
        for (const g of extractGenres(row.metaGenres)) if (!merged.has(g.name)) merged.set(g.name, g.slug);
      }
      const items = [...merged.entries()].map(([name, slug]) => ({ name, slug }))
        .sort((a, b) => a.name.localeCompare(b.name));
      cache = { at: Date.now(), items };
      return items;
    } catch (error) {
      console.error("genres: load failed, serving stale/empty", error instanceof Error ? error.message : error);
      return cache?.items ?? [];
    } finally { inflight = null; }
  })();
  return inflight;
}
