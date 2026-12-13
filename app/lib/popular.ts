/**
 * Pure Popular-ranking helpers for home.tsx.
 *
 * The loader aggregates History / Bookmark counts per contentId (DB side);
 * this module only turns those counts into a ranked komik list. It knows
 * nothing about Prisma, so it is unit-tested in popular.test.ts.
 *
 * Data facts the ranking relies on (verified in source):
 * - History.contentId is a chapterId (MangaReader upserts chapterId,
 *   chapter loader reads History by chapterId).
 * - Bookmark.contentId is a chapterId in the current flow too, but older
 *   rows may hold a komik id/slug (bookmark page links via /komik/:id,
 *   which resolves chapterId first, then komik id/slug). The loader
 *   therefore resolves chapterId -> komikId first and falls back to a
 *   direct Komik id/slug match; this function just consumes the resolved
 *   mapping. Unresolvable contentIds are dropped, never faked.
 */

/** One aggregated DB row: how many times a contentId was read/bookmarked. */
export type RankedCount = { contentId: string; count: number };

export type PopularRanking = { komikId: string; count: number };

/** Start of a ranking window: `days` days before `now`. */
export function windowStart(now: Date, days: number): Date {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

/**
 * Sum counts per komik (one komik read via several chapters adds up),
 * drop contentIds that resolve to no komik, sort by count desc with a
 * deterministic komikId tie-break, and take the top `limit`.
 */
export function rankKomikIds(
  counts: RankedCount[],
  resolveKomikId: (contentId: string) => string | undefined,
  limit = 10,
): PopularRanking[] {
  const totals = new Map<string, number>();
  for (const { contentId, count } of counts) {
    if (!Number.isFinite(count) || count <= 0) continue;
    const komikId = resolveKomikId(contentId);
    if (!komikId) continue;
    totals.set(komikId, (totals.get(komikId) ?? 0) + count);
  }
  return [...totals.entries()]
    .map(([komikId, count]) => ({ komikId, count }))
    .sort((a, b) => b.count - a.count || a.komikId.localeCompare(b.komikId))
    .slice(0, Math.max(0, limit));
}

export type PopularCandidate = {
  id: string;
  rating: number;
  views: number;
  chaptersCount: number;
  latestAt: number;
};

/** Fill a sparse real-data tab from a distinct real metric, never by
 *  copying another tab: weekly=rating, monthly=views,
 *  all-time=chapters. Tie-break is id only: shared secondary metrics
 *  (views/rating) made weekly and monthly converge to identical lists
 *  when ratings were missing (0) in live data. */
export function fillPopular<T extends PopularCandidate>(
  current: T[],
  candidates: T[],
  metric: "latestAt" | "views" | "chaptersCount" | "rating",
  limit = 10,
): T[] {
  const seen = new Set(current.map((item) => item.id));
  const fallback = [...candidates]
    .filter((item) => !seen.has(item.id))
    .sort((a, b) => b[metric] - a[metric] || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, limit - current.length));
  return [...current, ...fallback].slice(0, limit);
}
