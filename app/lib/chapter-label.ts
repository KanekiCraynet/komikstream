const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CUID = /^c[a-z0-9]{20,}$/i;

/** Legacy placeholder chapterId: old scrape stored the manga UUID as the
 *  chapterId (100 such rows live 2026-12-12). Sanka canonical chapterIds
 *  are slugs: `<source-manga-slug>-chapter-<n>` (source slug may carry a
 *  numeric prefix, e.g. `643859-academys-genius-swordmaster-chapter-166`),
 *  served at /comic/<source>/chapter/<chapterId>. Never link/fetch UUIDs. */
export const isUuidChapterId = (s?: string | null): boolean =>
  typeof s === "string" && UUID.test(s.trim());

export const isCanonicalChapterId = (s?: string | null): boolean =>
  typeof s === "string" && /^[a-z0-9][a-z0-9._-]*$/i.test(s.trim()) &&
  !UUID.test(s.trim()) && !CUID.test(s.trim());

/** Chapter number from title/slug, trying every candidate (a bare title
 *  like "Wind Breaker" must not hide the number in its slug). */
export function chapterNumber(raw?: string | (string | null | undefined)[] | null): number | null {
  for (const item of Array.isArray(raw) ? raw : [raw]) {
    if (!item) continue;
    const s = item.trim();
    if (!s || UUID.test(s) || CUID.test(s)) continue;
    // Decimal chapters arrive as 12.5, 12,5 (ID), or slug-encoded 12-5.
    // A title candidate is tried first, so a re-upload slug x-chapter-10-2
    // titled "Chapter 10" still reads 10, never 10,2.
    const m = s.match(/chapter[-_](\d+)-(\d{1,2})(?:[-_].*)?$/i)
      ?? s.match(/chapter[-_\s]*(\d+(?:[.,]\d+)?)/i)
      ?? s.match(/\bch\.?\s*(\d+(?:[.,]\d+)?)\b/i)
      ?? (!/[0-9a-f]{8}-/i.test(s) ? s.match(/-(\d+(?:[.,]\d+)?)(?:[-_].*)?$/) : null);
    if (m) return parseFloat(m[2] ? `${m[1]}.${m[2]}` : m[1].replace(",", "."));
  }
  return null;
}

export const formatChapterNumber = (n: number) =>
  Number.isInteger(n) ? String(n)
    : String(parseFloat(n.toFixed(3))).replace(".", ",");

/** Human chapter label, never a raw UUID/cuid. Fallback may be a derived
 *  number (index from oldest) when title/slug carry none. */
export function chapterLabel(
  raw?: string | (string | null | undefined)[] | null,
  fallback: string | number = "Chapter terbaru",
): string {
  const n = chapterNumber(raw);
  if (n !== null) return `Chapter ${formatChapterNumber(n)}`;
  return typeof fallback === "number" ? `Chapter ${formatChapterNumber(fallback)}` : fallback;
}

export function chapterLabelShort(
  raw?: string | (string | null | undefined)[] | null,
  fallback: string | number = "Chapter terbaru",
): string {
  return chapterLabel(raw, fallback).replace(/^Chapter /, "Ch. ");
}

export type NumberedChapter<T> = T & { number: number };

/** Assign a number to every chapter: parsed when present, else index from
 *  oldest. Source lists are newest-first; an ascending parsed sequence
 *  flips the index direction. */
export function assignChapterNumbers<T extends { slug: string; title?: string; number?: number }>(
  list: T[],
): NumberedChapter<T>[] {
  // Source `number` field wins: it carries decimals (10.5) that a
  // hyphen-encoded slug cannot state unambiguously.
  const parsed = list.map((c) =>
    typeof c.number === "number" && Number.isFinite(c.number) && c.number >= 0
      ? c.number : chapterNumber([c.title, c.slug]));
  const known = parsed.filter((n): n is number => n !== null);
  const ascending = known.length > 1 && known[0] < known[known.length - 1];
  return list.map((c, i) => ({
    ...c,
    number: parsed[i] ?? (ascending ? i + 1 : list.length - i),
  }));
}

/** Latest = max chapter number, never the oldest row sync inserted last. */
export function latestChapter<T extends { slug: string; title?: string; number?: number }>(
  list: T[],
): NumberedChapter<T> | undefined {
  const numbered = assignChapterNumbers(list);
  return numbered.reduce<NumberedChapter<T> | undefined>(
    (best, c) => (!best || c.number > best.number ? c : best), undefined);
}

/** Latest canonical chapterId from DB rows, ignoring UUID placeholders.
 *  Resolution target for legacy /<uuid> chapter URLs. */
export function canonicalLatestChapterId(ids: string[]): string | undefined {
  return latestChapter(ids.filter(isCanonicalChapterId).map((slug) => ({ slug })))?.slug;
}

/** Numeric rating from either decimal separator ("8,8" display or "8.8" data). */
export function parseRating(raw?: string | number | null): number | undefined {
  if (raw === null || raw === undefined || raw === "" || raw === "-") return undefined;
  const n = typeof raw === "number" ? raw : parseFloat(String(raw).replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return undefined;
  // Sources mix 0-10 and 0-100 scales; display/JSON-LD/stars are 0-10.
  if (n <= 10) return n;
  return n <= 100 ? n / 10 : undefined;
}

/** Rating display: one decimal, Indonesian comma ("9" -> "9,0"). */
export function formatRating(raw?: string | number | null): string | undefined {
  const n = parseRating(raw);
  return n === undefined ? undefined : n.toFixed(1).replace(".", ",");
}

/** Proxy URL for hotlink-blocked image hosts (reader/cover onError fallback). */
export function imgProxy(url: string): string {
  return `/api/img?url=${encodeURIComponent(url)}`;
}

/** Rotating chapter-media hosts 403 any foreign Referer and are flaky
 *  direct from browsers; serve those through /api/img first (verified:
 *  direct 200 no-referrer, 403 with kuromanga Referer, proxy 200).
 *  Mirrors the proxy allowlist in app/routes/api.img.ts. */
export function readerSrc(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    if ((host.endsWith(".lol") || host.endsWith(".asia")) && u.pathname.startsWith("/media/"))
      return imgProxy(url);
  } catch { /* fall through */ }
  return url;
}

/** Identity key for a chapter across slug variants: source numeric
 *  prefix, case, leading zeros and decimal separators collapse, so
 *  "643859-x-chapter-001" and "x-chapter-1" are the same chapter for
 *  history dedupe. Display/fetch keep the exact stored slug. */
export function canonicalChapterKey(chapterId: string): string {
  const s = chapterId.trim().toLowerCase();
  const m = s.match(/^(.*?)-chapter-(\d+)(?:[-_.](\d{1,2}))?(?:[-_].*)?$/);
  if (!m) return s;
  // Optional "the" varies by source ("return-of-frozen-player" vs
  // "return-of-the-frozen-player"): one chapter, one history key.
  const series = m[1].replace(/^\d{4,}-/, "").replace(/(^|-)the(?=-|$)/g, "$1").replace(/-{2,}/g, "-").replace(/^-|-$/g, "");
  const num = m[3] ? `${Number(m[2])}.${m[3].replace(/0+$/, "")}`.replace(/\.$/, "") : String(Number(m[2]));
  return `${series}-chapter-${num}`;
}
