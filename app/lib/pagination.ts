/**
 * Pure pagination + page-link helpers.
 *
 * No server / DB / network imports — safe to use in loaders and components,
 * and unit-tested in pagination.test.ts.
 */

/** Parse a `?page=`-style query value. Never NaN, never < 1. */
export function parsePage(
  raw: string | null | undefined,
  pageCount?: number,
): number {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n < 1) return 1;
  if (pageCount !== undefined && pageCount >= 1 && n > pageCount) return pageCount;
  return n;
}

/** Number of pages for `total` items at `pageSize` per page (0 when empty). */
export function pageCount(total: number, pageSize: number): number {
  if (pageSize < 1) throw new Error("pageSize must be >= 1");
  if (total <= 0) return 0;
  return Math.ceil(total / pageSize);
}

/** Prisma `skip` for a 1-based page. */
export function offsetForPage(page: number, pageSize: number): number {
  return (Math.max(1, Math.floor(page)) - 1) * pageSize;
}

/**
 * Build a `?key=page` href that keeps the other current query params
 * (e.g. `?genre=` on /manga, `?q=` on /search). `params` comes from
 * `useSearchParams()` in the component.
 */
export function pageHref(
  params: URLSearchParams,
  key: string,
  page: number,
): string {
  const next = new URLSearchParams(params);
  next.set(key, String(page));
  const query = next.toString();
  return query ? `?${query}` : "?";
}
