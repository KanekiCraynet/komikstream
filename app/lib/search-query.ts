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
    // Apostrophes vanish ("Reader's" = "readers" = "reader s" typed
    // without one); other punctuation becomes a word break.
    .replace(/['\u2018\u2019\u02bc`\u00b4]/g, "")
    .replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();

/** Rank: exact title/alt-title 0, title substring 1, genre 2,
 *  author/artist 3; -1 = no match. Exact wins over a longer title that
 *  merely contains the query. Genre slugs ("martial-arts") and names
 *  ("Martial Arts") both match. */
export function searchRank(item: SearchableManga, query: string): number {
  const needle = fold(query);
  if (!needle) return -1;
  const titles = [item.title, item.otherTitle].filter(Boolean).map((t) => fold(t as string));
  if (titles.some((t) => t === needle)) return 0;
  if (titles.some((t) => t.includes(needle))) return 1;
  if (item.genres.some((genre) => fold(genre).includes(needle))) return 2;
  if ([item.author, item.artist].some((name) => name && fold(name).includes(needle))) return 3;
  return -1;
}
