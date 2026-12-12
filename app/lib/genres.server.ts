import { prisma } from "~/lib/db.server";
import type { GenreItem } from "~/lib/manga-types";
import { genresWithResults } from "~/lib/catalog";

// 5-minute in-process cache + single-flight; genre list changes only on seed.
const TTL_MS = 5 * 60 * 1000;
let cache: { at: number; items: GenreItem[] } | null = null;
let inflight: Promise<GenreItem[]> | null = null;

export async function listGenres(): Promise<GenreItem[]> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.items;
  inflight ??= (async () => {
    try {
      const rows = await prisma.komik.findMany({
        select: { title: true, genres: true, chapters: true, updatedAt: true,
          komikChapters: { take: 1, select: { chapterId: true } },
          _count: { select: { komikChapters: true } } },
      });
      // Only genres with at least one readable (canonical-chapter) series.
      const items = genresWithResults(rows);
      cache = { at: Date.now(), items };
      return items;
    } catch (error) {
      console.error("genres: load failed, serving stale/empty", error instanceof Error ? error.message : error);
      return cache?.items ?? [];
    } finally { inflight = null; }
  })();
  return inflight;
}
