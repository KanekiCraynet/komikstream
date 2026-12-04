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
