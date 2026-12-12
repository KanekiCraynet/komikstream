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
}

function load(): GuestProgress[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((e) => e && typeof e.chapterId === "string") : [];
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
  return load().find((entry) => entry.chapterId === chapterId)?.page ?? 0;
}

export function setChapterPage(
  chapterId: string,
  page: number,
  meta?: { title?: string | null; chapterLabel?: string; detailHref?: string | null },
) {
  const prev = load().find((entry) => entry.chapterId === chapterId);
  const list = load().filter((entry) => entry.chapterId !== chapterId);
  list.push({
    chapterId,
    page,
    updatedAt: new Date().toISOString(),
    title: meta?.title ?? prev?.title,
    chapterLabel: meta?.chapterLabel ?? prev?.chapterLabel,
    detailHref: meta?.detailHref ?? prev?.detailHref,
  });
  save(list);
}

/** Guest reading history, newest first (for /history when signed out). */
export function listGuestHistory(): GuestProgress[] {
  // Insertion index breaks same-millisecond ties (append = newest).
  return load().map((e, i) => [e, i] as const)
    .sort((a, b) => b[0].updatedAt.localeCompare(a[0].updatedAt) || b[1] - a[1])
    .map(([e]) => e);
}

export function removeGuestHistory(chapterId: string) {
  save(load().filter((entry) => entry.chapterId !== chapterId));
}

export function clearGuestHistory() {
  save([]);
}
