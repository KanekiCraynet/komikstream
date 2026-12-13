/**
 * Pure search-query validation for /search.
 *
 * Rules: trim, max 100 chars, minimum 2 chars to hit the DB. A query that is
 * empty or 1 char long never reaches Prisma — the loader returns an empty
 * result with `tooShort` so the UI can say so honestly.
 * No server / DB imports — unit-tested in search-query.test.ts.
 */

export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 100;

export function normalizeSearchQuery(
  raw: string | null | undefined,
  maxLength: number = SEARCH_MAX_LENGTH,
): { query: string; tooShort: boolean } {
  const query = (raw ?? "").trim().slice(0, maxLength);
  return { query, tooShort: query.length > 0 && query.length < SEARCH_MIN_LENGTH };
}

export type SearchableManga = {
  title: string;
  otherTitle?: string;
  author?: string;
  artist?: string;
  genres: string[];
};
const fold = (value: string) =>
  value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();

/** Rank: title/alt-title 0, genre 1, author/artist 2; -1 = no match. Genre slugs
 *  ("martial-arts") and names ("Martial Arts") both match. */
export function searchRank(item: SearchableManga, query: string): number {
  const needle = fold(query);
  if (!needle) return -1;
  if (fold(item.title).includes(needle) || (item.otherTitle && fold(item.otherTitle).includes(needle))) return 0;
  if (item.genres.some((genre) => fold(genre).includes(needle))) return 1;
  if ([item.author, item.artist].some((name) => name && fold(name).includes(needle))) return 2;
  return -1;
}
