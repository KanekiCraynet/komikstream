import { isCanonicalChapterId } from "./chapter-label";
import { extractGenres, genreSlugify, hasGenre, mergeMetadata, metadataChapters, type GenreItem } from "./manga-types";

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
export function normalizeStatus(raw?: string): string {
  const s = (raw ?? "").trim().toLowerCase();
  if (/berjalan|ongoing|on going|publishing|updating/.test(s)) return "ongoing";
  if (/tamat|completed|complete|finished|end/.test(s)) return "completed";
  return "";
}

type ChapterRow = { chapterId: string };
export type CatalogRow = {
  title: string;
  genres: unknown;
  chapters: unknown;
  updatedAt?: Date | string;
  komikChapters?: ChapterRow[];
  _count?: { komikChapters: number };
};

/** Canonical chapter count: metadata list wins; DB rows are fallback.
 *  Zero = unsynced/empty series, hidden from every listing surface. */
export function canonicalChapterCount(row: CatalogRow): number {
  const meta = metadataChapters(row.chapters, row.genres).length;
  if (meta > 0) return meta;
  const dbCanonical = (row.komikChapters ?? []).filter((c) =>
    isCanonicalChapterId(c.chapterId),
  ).length;
  // Loader only samples a few DB rows; _count is the real total and UUID
  // placeholders were purged, so trust it when a canonical row is sampled.
  if (dbCanonical > 0) return Math.max(dbCanonical, row._count?.komikChapters ?? 0);
  return 0;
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

export function filterSortCatalog<T extends CatalogRow>(rows: T[], f: CatalogFilters): T[] {
  const q = f.q.toLowerCase();
  const kept = rows.filter((row) => {
    if (!hasCanonicalChapters(row)) return false;
    if (f.genre && !hasGenre(row, f.genre)) return false;
    if (q && !row.title.toLowerCase().includes(q)) return false;
    const meta = mergeMetadata(row.chapters, row.genres);
    if (f.status && normalizeStatus(meta.status) !== f.status) return false;
    if (f.type && (meta.type ?? "").trim().toLowerCase() !== f.type) return false;
    return true;
  });
  const rating = (r: T) => parseFloat((mergeMetadata(r.chapters, r.genres).rating ?? "").replace(",", ".")) || 0;
  const time = (r: T) => (r.updatedAt ? new Date(r.updatedAt).getTime() || 0 : 0);
  return kept.sort((a, b) => {
    switch (f.sort) {
      case "rating": return rating(b) - rating(a) || time(b) - time(a);
      case "az": return a.title.localeCompare(b.title, "id");
      case "chapters": return canonicalChapterCount(b) - canonicalChapterCount(a) || time(b) - time(a);
      default: return time(b) - time(a);
    }
  });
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
  if (id && ID_MONTHS[id[2].slice(0, 3).toLowerCase()] !== undefined)
    return new Date(+id[3], ID_MONTHS[id[2].slice(0, 3).toLowerCase()], +id[1]);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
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
  if (!d) return { label: raw?.trim() || undefined, isNew: false };
  const diff = now - d.getTime();
  const isNew = diff >= 0 && diff < 86_400_000;
  if (diff < 0) return { label: d.toLocaleDateString("id", { day: "numeric", month: "short" }), isNew: false };
  const m = Math.floor(diff / 60_000);
  if (m < 60) return { label: m <= 1 ? "baru saja" : `${m} mnt lalu`, isNew };
  const h = Math.floor(m / 60);
  if (h < 24) return { label: `${h} jam lalu`, isNew };
  const days = Math.floor(h / 24);
  if (days < 30) return { label: `${days} hari lalu`, isNew };
  return { label: d.toLocaleDateString("id", { day: "numeric", month: "short", year: "numeric" }), isNew };
}
