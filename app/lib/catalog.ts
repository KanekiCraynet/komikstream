import { chapterNumber, isCanonicalChapterId } from "./chapter-label";
import { searchRank } from "./search-query";
import { extractGenres, genreSlugify, hasGenre, mergeMetadata, metadataChapters, ratingOf, type GenreItem } from "./manga-types";

export type CatalogSort = "latest" | "rating" | "az" | "chapters";
export const CATALOG_SORTS: { key: CatalogSort; label: string }[] = [
  { key: "latest", label: "Terbaru" },
  { key: "rating", label: "Rating" },
  { key: "az", label: "A–Z" },
  { key: "chapters", label: "Chapter terbanyak" },
];
export const CATALOG_STATUSES = [
  { key: "ongoing", label: "Berjalan" },
  { key: "completed", label: "Tamat" },
] as const;
export const CATALOG_TYPES = ["Manhwa", "Manga", "Manhua"] as const;

export type CatalogFilters = {
  genre: string | null;
  q: string;
  sort: CatalogSort;
  status: string;
  type: string;
};

export function parseCatalogFilters(params: URLSearchParams): CatalogFilters {
  const sort = params.get("sort");
  const status = (params.get("status") ?? "").toLowerCase();
  const type = (params.get("type") ?? "").toLowerCase();
  return {
    genre: genreSlugify(params.get("genre")) || null,
    q: (params.get("q") ?? "").trim().slice(0, 100),
    sort: CATALOG_SORTS.some((s) => s.key === sort) ? (sort as CatalogSort) : "latest",
    status: CATALOG_STATUSES.some((s) => s.key === status) ? status : "",
    type: CATALOG_TYPES.some((t) => t.toLowerCase() === type) ? type : "",
  };
}

/** Genre chip href: switch genre but keep active q/sort/status/type
 *  filters; page resets since the result set changes. */
export function genreHref(params: URLSearchParams, slug: string | null): string {
  const next = new URLSearchParams();
  for (const key of ["q", "sort", "status", "type"]) {
    const v = params.get(key);
    if (v) next.set(key, v);
  }
  if (slug) next.set("genre", genreSlugify(slug));
  const qs = next.toString();
  return qs ? `/manga?${qs}` : "/manga";
}

/** Normalize scraper status spellings (ID + EN) to ongoing/completed. */
/** Canonical comic type from any spelling/genre-tag ("Manhwa (KR)",
 *  genre list containing "Manhwa"); "" when unknown. */
export function normalizeType(raw?: string, genres?: unknown): string {
  const hay = `${raw ?? ""} ${JSON.stringify(genres ?? "")}`.toLowerCase();
  if (/\bmanhwa\b/.test(hay)) return "manhwa";
  if (/\bmanhua\b/.test(hay)) return "manhua";
  if (/\bmanga\b/.test(hay)) return "manga";
  return "";
}

export function normalizeStatus(raw?: string): string {
  const s = (raw ?? "").trim().toLowerCase();
  if (/berjalan|ongoing|on going|publishing|updating/.test(s)) return "ongoing";
  if (/tamat|completed|complete|finished|end/.test(s)) return "completed";
  return "";
}

type ChapterRow = { chapterId: string };
export type CatalogRow = {
  id?: string;
  slug?: string;
  title: string;
  genres: unknown;
  chapters: unknown;
  updatedAt?: Date | string;
  komikChapters?: ChapterRow[];
  _count?: { komikChapters: number };
};

/** Drop duplicate chapters: same slug (case/trailing-slash variants)
 *  or same parsed chapter number under a variant slug (re-uploads like
 *  `x-chapter-10` + `x-chapter-10-2`). First occurrence wins — source
 *  lists are newest-first, so the kept entry is the preferred one.
 *  Unnumbered chapters only dedupe by slug; their fallback numbers are
 *  positional and must not collide with real numbers. */
export function dedupeChapters<T extends { slug: string; title?: string; number?: number }>(list: T[]): T[] {
  const slugs = new Set<string>();
  const numbers = new Set<number>();
  return list.filter((c) => {
    const slug = c.slug.trim().toLowerCase().replace(/\/+$/, "");
    if (slugs.has(slug)) return false;
    const n = typeof c.number === "number" && Number.isFinite(c.number) ? c.number : chapterNumber([c.title, c.slug]);
    if (n !== null && numbers.has(n)) return false;
    slugs.add(slug);
    if (n !== null) numbers.add(n);
    return true;
  });
}

/** Canonical chapter count: metadata list wins; DB rows are fallback.
 *  Zero = unsynced/empty series, hidden from every listing surface. */
export function canonicalChapterCount(row: CatalogRow): number {
  const meta = dedupeChapters(metadataChapters(row.chapters, row.genres)).length;
  if (meta > 0) return meta;
  const dbCanonical = (row.komikChapters ?? []).filter((c) =>
    isCanonicalChapterId(c.chapterId),
  ).length;
  // Loader only samples a few DB rows; _count is the real total and UUID
  // placeholders were purged, so trust it when a canonical row is sampled.
  if (dbCanonical > 0) return Math.max(dbCanonical, row._count?.komikChapters ?? 0);
  return 0;
}
/** Highest chapter number shown on cards; "Chapter terbanyak" sorts
 *  by this so order matches the Ch. N labels users see. */
export function latestChapterNumber(row: CatalogRow): number {
  return Math.max(0, ...metadataChapters(row.chapters, row.genres)
    .map((c) => (typeof c.number === "number" && Number.isFinite(c.number) ? c.number : chapterNumber([c.title, c.slug])) ?? 0));
}
export const hasCanonicalChapters = (row: CatalogRow) => canonicalChapterCount(row) > 0;

/** Genres that actually yield results (empty series do not count). */
export function genresWithResults(rows: CatalogRow[]): GenreItem[] {
  const seen = new Map<string, string>();
  for (const row of rows) {
    if (!hasCanonicalChapters(row)) continue;
    for (const g of [...extractGenres(row.genres),
      ...extractGenres(mergeMetadata(row.chapters, row.genres).genres)])
      if (!seen.has(g.slug)) seen.set(g.slug, g.name);
  }
  return [...seen.entries()].map(([slug, name]) => ({ name, slug }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Latest-sort key shared by catalog + home: newest chapter date
 *  quantized to a UTC day, capped today (future = scheduled). */
export function latestDayKey(t: number, snapshot = Date.now()): number {
  return Math.min(Math.floor(t / 86_400_000), Math.floor(snapshot / 86_400_000));
}

export function filterSortCatalog<T extends CatalogRow>(rows: T[], f: CatalogFilters): T[] {
  // q matches like /search (title, then genre, then author/artist via
  // searchRank), not title only; rank is the primary order when q is
  // set, the chosen sort breaks ties within a rank.
  const ranks = new Map<T, number>();
  const kept = rows.filter((row) => {
    if (!hasCanonicalChapters(row)) return false;
    if (f.genre && !hasGenre(row, f.genre)) return false;
    const meta = mergeMetadata(row.chapters, row.genres);
    if (f.q) {
      const genres = [...extractGenres(row.genres), ...extractGenres(row.chapters)]
        .flatMap((g) => [g.name, g.slug]);
      const rank = searchRank(
        { title: row.title, otherTitle: meta.searchAlt ?? meta.otherTitle, author: meta.author, artist: meta.artist, genres }, f.q);
      if (rank < 0) return false;
      ranks.set(row, rank);
    }
    if (f.status && normalizeStatus(meta.status) !== f.status) return false;
    if (f.type && normalizeType(meta.type, [row.genres, meta.genres]) !== f.type) return false;
    return true;
  });
  const rating = (r: T) => parseFloat((ratingOf(r.chapters, r.genres) ?? "").replace(",", ".")) || 0;
  // Stable snapshot: one "now" per sort, latest keys quantized to a
  // UTC day and capped at today. Relative source dates ("2 jam lalu")
  // and sync-touched updatedAt otherwise drift between page requests,
  // reshuffling rows across pages (duplicates/gaps). Future-dated
  // chapters are scheduled, not newest.
  const snapshot = Date.now();
  const latestCache = new Map<T, number>();
  const latestAt = (r: T) => {
    let v = latestCache.get(r);
    if (v === undefined) {
      const newest = Math.max(0, ...metadataChapters(r.chapters, r.genres)
        .map((c) => parseChapterDate(c.date ?? c.releaseTime, snapshot)?.getTime() ?? 0));
      const fallback = r.updatedAt ? new Date(r.updatedAt).getTime() || 0 : 0;
      v = latestDayKey(newest || fallback, snapshot);
      latestCache.set(r, v);
    }
    return v;
  };
  // Deterministic tiebreak only (no volatile updatedAt secondary):
  // equal rating/date/count rows must not swap across page requests.
  const tie = (a: T, b: T) =>
    a.title.localeCompare(b.title, "id") ||
    (a.slug ?? "").localeCompare(b.slug ?? "") ||
    (a.id ?? "").localeCompare(b.id ?? "");
  return kept.sort((a, b) => {
    const byRank = (ranks.get(a) ?? 0) - (ranks.get(b) ?? 0);
    if (byRank) return byRank;
    switch (f.sort) {
      case "rating": return rating(b) - rating(a) || tie(a, b);
      case "az": return tie(a, b);
      case "chapters": return latestChapterNumber(b) - latestChapterNumber(a) || canonicalChapterCount(b) - canonicalChapterCount(a) || tie(a, b);
      default: return latestAt(b) - latestAt(a) || tie(a, b);
    }
  });
}

/** Detail chapter search: a numeric query ("10", "10,5", "ch 10.5")
 *  matches that exact chapter only — substring search made "1" return
 *  1, 10-19, 21, 100... Text queries match chapter titles. */
export function chapterMatchesQuery(
  chapter: { slug: string; title?: string; number?: number },
  rawQuery: string,
): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const numeric = q.replace(/^(?:chapter|ch\.?)\s*/, "");
  // Partial decimal while typing: "10." / "10," = every 10.x,
  // ".5" / ",5" = every x,5. Full decimals stay exact ("10,5" != 10,55).
  if (/^\d+[.,]$/.test(numeric) || /^[.,]\d+$/.test(numeric)) {
    const have = typeof chapter.number === "number" && Number.isFinite(chapter.number)
      ? chapter.number : chapterNumber([chapter.title, chapter.slug]);
    if (have === null) return false;
    const [whole, frac = ""] = String(have).split(".");
    return numeric.endsWith(".") || numeric.endsWith(",")
      ? whole === numeric.slice(0, -1) && frac !== ""
      : frac === numeric.slice(1);
  }
  if (/^\d+(?:[.,]\d+)?$/.test(numeric)) {
    const want = parseFloat(numeric.replace(",", "."));
    const have = typeof chapter.number === "number" && Number.isFinite(chapter.number)
      ? chapter.number : chapterNumber([chapter.title, chapter.slug]);
    return have !== null && Math.abs(have - want) < 1e-9;
  }
  return (chapter.title ?? "").toLowerCase().includes(q);
}

/** Relative time + freshness for chapter dates. Source dates arrive as
 *  ISO, "12 Des 2026", or relative strings; unparseable stays as-is. */
const ID_MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, mei: 4, may: 4, jun: 5, jul: 6,
  agu: 7, aug: 7, sep: 8, okt: 9, oct: 9, nov: 10, des: 11, dec: 11,
};
export function parseChapterDate(raw?: string, now = Date.now()): Date | null {
  if (!raw) return null;
  const s = raw.trim();
  if (/^(baru saja|just now|hari ini|today)$/i.test(s)) return new Date(now);
  if (/^(kemarin|yesterday)$/i.test(s)) return new Date(now - 86_400_000);
  const rel = s.match(/(\d+)\s*(menit|mnt|jam|hari|minggu|bulan|tahun|minutes?|hours?|days?|weeks?|months?|years?|h|d)\b/i);
  if (rel && /lalu|ago/i.test(s)) {
    const unit = rel[2].toLowerCase();
    const mult = /menit|mnt|minute/.test(unit) ? 60_000
      : /jam|hour|^h$/.test(unit) ? 3_600_000
      : /hari|day|^d$/.test(unit) ? 86_400_000
      : /minggu|week/.test(unit) ? 604_800_000
      : /bulan|month/.test(unit) ? 2_592_000_000
      : 31_536_000_000;
    return new Date(now - parseInt(rel[1], 10) * mult);
  }
  const id = s.match(/(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{4})/);
  if (id && ID_MONTHS[id[2].slice(0, 3).toLowerCase()] !== undefined) {
    const month = ID_MONTHS[id[2].slice(0, 3).toLowerCase()];
    const d = new Date(+id[3], month, +id[1]);
    // Reject rollovers ("32 Des 2026" -> Jan) instead of inventing a date.
    if (+id[3] < 2000 || +id[3] > new Date(now).getFullYear() + 1) return null;
    return d.getFullYear() === +id[3] && d.getMonth() === month && d.getDate() === +id[1]
      ? d : null;
  }
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  if (iso && (d.getUTCFullYear() !== +iso[1] || d.getUTCMonth() !== +iso[2] - 1
    || d.getUTCDate() !== +iso[3])) return null; // "2026-02-30" rollover
  // Placeholder/epoch and far-future years are scraper garbage, not dates.
  const year = d.getFullYear();
  if (year < 2000 || year > new Date(now).getFullYear() + 1) return null;
  return d;
}

export function relativeChapterTime(raw?: string, now = Date.now()): { label?: string; isNew: boolean } {
  const d = parseChapterDate(raw, now);
  // Relative-only source dates ("11 bulan yang lalu") have no true
  // calendar date; normalize wording instead of inventing one.
  if (d && raw && /lalu|ago/i.test(raw) && now - d.getTime() >= 30 * 86_400_000) {
    const days = Math.floor((now - d.getTime()) / 86_400_000);
    const label = days < 365 ? `${Math.max(1, Math.round(days / 30))} bulan lalu`
      : `${Math.max(1, Math.round(days / 365))} tahun lalu`;
    return { label, isNew: false };
  }
  // Unparseable raw strings are hidden, never echoed as if they were a
  // date; callers render nothing when label is undefined.
  if (!d) return { label: undefined, isNew: false };
  const diff = now - d.getTime();
  // Small future skew (timezone/sync clock) still counts as just out;
  // a genuinely future date is labelled as scheduled with its year,
  // never dressed up as a past release.
  if (diff < -86_400_000)
    return { label: `Rilis ${d.toLocaleDateString("id", { day: "numeric", month: "short", year: "numeric" })}`, isNew: false };
  const isNew = diff < 86_400_000;
  if (diff < 0) return { label: "baru saja", isNew };
  const m = Math.floor(diff / 60_000);
  if (m < 60) return { label: m <= 1 ? "baru saja" : `${m} mnt lalu`, isNew };
  const h = Math.floor(m / 60);
  if (h < 24) return { label: `${h} jam lalu`, isNew };
  const days = Math.floor(h / 24);
  if (days < 30) return { label: `${days} hari lalu`, isNew };
  return { label: d.toLocaleDateString("id", { day: "numeric", month: "short", year: "numeric" }), isNew };
}
