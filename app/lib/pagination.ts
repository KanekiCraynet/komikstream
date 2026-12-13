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

/** Page numbers with ellipsis gaps: [1, "…", 4, 5, 6, "…", 20]. */
export function pageWindow(page: number, total: number): (number | "…")[] {
  if (total < 1) return [];
  const nums = [...new Set([1, page - 1, page, page + 1, total]
    .filter((n) => n >= 1 && n <= total))].sort((a, b) => a - b);
  return nums.flatMap((n, i) => (i > 0 && n - nums[i - 1] > 1 ? ["…" as const, n] : [n]));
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
  // Canonical page 1 carries no param; duplicates collapse via delete/set.
  if (page <= 1) next.delete(key);
  else next.set(key, String(Math.floor(page)));
  const query = next.toString();
  return query ? `?${query}` : "?";
}

/** Canonical URL for a paginated route, or null when already canonical.
 *  Strips page=1/invalid, clamps past-the-end, collapses duplicates and
 *  decimals (page=2.9, page=02) so one page has exactly one URL. */
export function canonicalPageUrl(url: URL, key: string, totalPages: number): string | null {
  const raw = url.searchParams.getAll(key);
  if (!raw.length) return null;
  const page = parsePage(raw[0], Math.max(totalPages, 1));
  const next = new URL(url);
  if (page <= 1) next.searchParams.delete(key);
  else next.searchParams.set(key, String(page));
  const target = `${next.pathname}${next.search}${next.hash}`;
  return target === `${url.pathname}${url.search}${url.hash}` ? null : target;
}
