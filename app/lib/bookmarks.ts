const STORE_KEY = "kuromanga:bookmarks";
const MAX_ENTRIES_GUEST = 200;
export const BOOKMARKS_EVENT = "kuromanga:bookmarks-changed";

export interface GuestBookmark {
  slug: string;
  title: string;
  cover?: string;
  chapterLabel?: string;
  addedAt: string;
}

function load(): GuestBookmark[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list)
      ? list.filter((e) => e && typeof e.slug === "string" && typeof e.title === "string")
      : [];
  } catch {
    return [];
  }
}

function save(list: GuestBookmark[]) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(list.slice(-MAX_ENTRIES_GUEST)));
  } catch { /* storage unavailable/full: bookmarks are best-effort */ }
  // Same-tab listeners (cards, detail, /bookmark) sync without a reload;
  // other tabs get the native "storage" event.
  if (typeof window !== "undefined") window.dispatchEvent(new Event(BOOKMARKS_EVENT));
}

/** Guest bookmarks, newest first. */
export function listGuestBookmarks(): GuestBookmark[] {
  return load().map((e, i) => [e, i] as const)
    .sort((a, b) => (b[0].addedAt ?? "").localeCompare(a[0].addedAt ?? "") || b[1] - a[1])
    .map(([e]) => e);
}

export function isGuestBookmarked(slug: string): boolean {
  return load().some((e) => e.slug === slug);
}

/** Toggle one title; returns the new bookmarked state. */
export function toggleGuestBookmark(entry: Omit<GuestBookmark, "addedAt">): boolean {
  const list = load();
  if (list.some((e) => e.slug === entry.slug)) {
    save(list.filter((e) => e.slug !== entry.slug));
    return false;
  }
  list.push({ ...entry, addedAt: new Date().toISOString() });
  save(list);
  return true;
}

export function removeGuestBookmark(slug: string) {
  save(load().filter((e) => e.slug !== slug));
}

export function clearGuestBookmarks() {
  save([]);
}
