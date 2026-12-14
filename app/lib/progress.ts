import { canonicalChapterKey, chapterNumber } from "./chapter-label";
import { displayTitle } from "./title";
const STORE_KEY = "komikstream_progress";
const MAX_ENTRIES_GUEST = 100;

export interface GuestProgress {
  chapterId: string;
  page: number;
  updatedAt: string;
  /** Display fields recorded by the reader; absent on pre-QA2 entries. */
  title?: string;
  chapterLabel?: string;
  detailHref?: string;
  /** Chapter page count recorded by the reader; absent on older
   *  entries, which then show page-only progress (no percent). */
  totalPages?: number;
  /** Intra-page scroll ratio 0..1 (long-strip pages are taller than
   *  the viewport; page alone resumed at the page top). */
  ratio?: number;
  isLatestChapter?: boolean;
  cover?: string;
}

/** Series slug inside a chapterId, minus source numeric prefix. */
export function seriesSlugFromChapterId(chapterId: string): string {
  return chapterId.toLowerCase().replace(/-chapter-.*$/i, "").replace(/^\d{4,}-/, "");
}

/** Human title from a slug ("643859-academys-genius-swordmaster-chapter-166"
 *  -> "Academys Genius Swordmaster"). Backfill only; real titles win. */
export function titleFromChapterId(chapterId: string): string {
  return displayTitle(seriesSlugFromChapterId(chapterId).split(/[-_]+/).filter(Boolean).join(" "));
}

const slugLike = (title: unknown, chapterId: string) =>
  typeof title !== "string" || !title.trim() ||
  title.trim().toLowerCase() === seriesSlugFromChapterId(chapterId) ||
  title.trim().toLowerCase() === seriesSlugFromChapterId(chapterId).replace(/-/g, " ") ||
  title.trim() === titleFromChapterId(chapterId).toUpperCase();

/** Legacy entries recorded before display meta (or with the raw slug as
 *  title) get title/detailHref/chapterLabel derived from chapterId. */
function backfill(e: GuestProgress): GuestProgress {
  const slug = seriesSlugFromChapterId(e.chapterId);
  const num = e.chapterId.match(/-chapter-(\d+)(?:-(\d{1,2}))?$/i);
  return {
    ...e,
    title: slugLike(e.title, e.chapterId) ? titleFromChapterId(e.chapterId) : e.title,
    detailHref: e.detailHref ?? (slug ? `/manga/${slug}` : undefined),
    chapterLabel: e.chapterLabel ?? (num ? `Chapter ${num[1]}${num[2] ? `,${num[2]}` : ""}` : undefined),
  };
}

function load(): GuestProgress[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    const clean = list.filter((e) => e && typeof e.chapterId === "string" && Number.isFinite(e.page))
      .map((e) => ({
        ...e,
        page: Math.max(0, Math.floor(e.page)),
        totalPages: Number.isFinite(e.totalPages) && e.totalPages >= 1 ? Math.floor(e.totalPages) : undefined,
        ratio: Number.isFinite(e.ratio) ? Math.min(1, Math.max(0, e.ratio)) : undefined,
      }));
    // Dedupe by canonical chapter key (slug variants of one chapter
    // recorded via different sources): newest wins, exact slug kept.
    const byId = new Map<string, GuestProgress>();
    clean.forEach((e) => {
      const key = canonicalChapterKey(e.chapterId);
      const prev = byId.get(key);
      if (!prev || String(e.updatedAt) >= String(prev.updatedAt)) byId.set(key, e);
    });
    return [...byId.values()].map(backfill);
  } catch {
    return [];
  }
}

function save(list: GuestProgress[]) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(list.slice(-MAX_ENTRIES_GUEST)));
  } catch { /* storage unavailable/full: history is best-effort */ }
}

export function getChapterPage(chapterId: string): number {
  return load().find((entry) => canonicalChapterKey(entry.chapterId) === canonicalChapterKey(chapterId))?.page ?? 0;
}

export function getChapterRatio(chapterId: string): number {
  return load().find((entry) => canonicalChapterKey(entry.chapterId) === canonicalChapterKey(chapterId))?.ratio ?? 0;
}

/** Series identity ignoring case/punctuation: title-case variants
 *  ("Reincarnation of…" vs "Reincarnation Of…") and slug variants
 *  (academy-s- vs academys-) are one series, not two. */
export const seriesKey = (v?: string | null) =>
  (v ?? "").toLowerCase().replace(/^\/manga\//, "").replace(/^\d{4,}[- ]/, "")
    // Optional "the" is a slug/title variant, not a different series.
    .replace(/\bthe\b/g, " ").replace(/[^a-z0-9]+/g, "");

type ProgressLike = { chapterId: string; detailHref?: string | null; title?: string | null;
  page?: number; ratio?: number; totalPages?: number; updatedAt?: string };
const seriesOf = (e: ProgressLike) => seriesKey(e.title) || seriesKey(e.detailHref)
  || seriesKey(seriesSlugFromChapterId(e.chapterId));
/** Furthest progress wins over most-recent: re-reading chapter 1 must
 *  not move Continue backwards from chapter 100. */
export function furthestProgress<T extends ProgressLike>(a: T, b: T): T {
  const rank = (e: T) => [chapterNumber(e.chapterId) ?? -1, e.page ?? 0, e.ratio ?? 0] as const;
  const [ac, ap, ar] = rank(a); const [bc, bp, br] = rank(b);
  if (ac !== bc) return ac > bc ? a : b;
  if (ap !== bp) return ap > bp ? a : b;
  if (ar !== br) return ar > br ? a : b;
  return String(a.updatedAt ?? "") >= String(b.updatedAt ?? "") ? a : b;
}
/** Last page reached: progress percent reads 100 there. */
export const isCompletedProgress = (e: ProgressLike) =>
  !!e.totalPages && e.totalPages >= 1 && (e.page ?? 0) >= e.totalPages - 1;
/** One entry per series (furthest progress), recency order kept. */
export function dedupeSeries<T extends ProgressLike>(list: T[]): T[] {
  const byKey = new Map<string, T>();
  for (const e of list) {
    const key = seriesOf(e);
    const prev = byKey.get(key);
    byKey.set(key, prev ? furthestProgress(prev, e) : e);
  }
  const chosen = new Set(byKey.values());
  return list.filter((e) => chosen.has(e));
}

/** Newest history entry for a series, matching slug/title variants. */
export function findSeriesResume<T extends { chapterId: string; detailHref?: string | null; title?: string | null }>(
  list: T[], slug: string, title?: string | null,
): T | undefined {
  const want = new Set([seriesKey(slug), seriesKey(title)].filter(Boolean));
  return list.filter((e) => want.has(seriesKey(e.title))
    || want.has(seriesKey(e.detailHref))
    || want.has(seriesKey(seriesSlugFromChapterId(e.chapterId))))
    .reduce<T | undefined>((best, e) => (best ? furthestProgress(best, e) : e), undefined);
}

export function setChapterPage(
  chapterId: string,
  page: number,
  meta?: { title?: string | null; chapterLabel?: string; detailHref?: string | null; totalPages?: number; ratio?: number },
) {
  const prev = load().find((entry) => canonicalChapterKey(entry.chapterId) === canonicalChapterKey(chapterId));
  const list = load().filter((entry) => canonicalChapterKey(entry.chapterId) !== canonicalChapterKey(chapterId));
  list.push({
    chapterId,
    page,
    updatedAt: new Date().toISOString(),
    title: meta?.title ?? prev?.title,
    chapterLabel: meta?.chapterLabel ?? prev?.chapterLabel,
    detailHref: meta?.detailHref ?? prev?.detailHref,
    totalPages: meta?.totalPages && meta.totalPages >= 1 ? Math.floor(meta.totalPages) : prev?.totalPages,
    ratio: meta?.ratio !== undefined && Number.isFinite(meta.ratio)
      ? Math.min(1, Math.max(0, meta.ratio)) : prev?.ratio,
  });
  save(list);
}

/** Guest reading history, newest first (for /history when signed out). */
export function listGuestHistory(): GuestProgress[] {
  const healed = load();
  save(healed); // persist slug-title backfill, not just display it
  // Insertion index breaks same-millisecond ties (append = newest).
  return healed.map((e, i) => [e, i] as const)
    .sort((a, b) => b[0].updatedAt.localeCompare(a[0].updatedAt) || b[1] - a[1])
    .map(([e]) => e);
}

export function removeGuestHistory(chapterId: string) {
  save(load().filter((entry) => canonicalChapterKey(entry.chapterId) !== canonicalChapterKey(chapterId)));
}

export function clearGuestHistory() {
  save([]);
}

/** Undo delete/clear: merge entries back, existing newer rows win. */
export function restoreGuestHistory(entries: GuestProgress[]) {
  const byId = new Map(load().map((e) => [canonicalChapterKey(e.chapterId), e]));
  for (const e of entries) if (!byId.has(canonicalChapterKey(e.chapterId))) byId.set(canonicalChapterKey(e.chapterId), e);
  save([...byId.values()].sort((a, b) => String(a.updatedAt).localeCompare(String(b.updatedAt))));
}

export interface CanonicalHistoryMeta {
  chapterId: string; title?: string; detailHref?: string; totalPages?: number; cover?: string;
  /** Entry chapter is the series' latest chapter in DB. */
  isLatestChapter?: boolean;
}

/** Overlay DB-canonical title/detail/total on guest entries. Only
 *  rows the DB actually resolved (detailHref present) override the
 *  locally recorded title; unresolved rows keep theirs instead of
 *  degrading to a slug-derived guess. Page/updatedAt stay local. */
export function mergeCanonicalHistory(
  entries: GuestProgress[], canonical: CanonicalHistoryMeta[],
): GuestProgress[] {
  const byKey = new Map(canonical.map((c) => [canonicalChapterKey(c.chapterId), c]));
  return entries.map((e) => {
    const c = byKey.get(canonicalChapterKey(e.chapterId));
    if (!c?.detailHref) return e;
    return { ...e, title: c.title || e.title, detailHref: c.detailHref,
      totalPages: c.totalPages ?? e.totalPages, isLatestChapter: c.isLatestChapter, cover: c.cover ?? e.cover };
  });
}
