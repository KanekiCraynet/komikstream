import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearGuestBookmarks,
  isGuestBookmarked,
  listGuestBookmarks,
  removeGuestBookmark,
  toggleGuestBookmark,
} from "./bookmarks";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
});

describe("guest bookmarks", () => {
  beforeEach(() => store.clear());

  it("toggles on and off, keeping display meta", () => {
    expect(toggleGuestBookmark({ slug: "lookism", title: "Lookism", chapterLabel: "Ch. 638" })).toBe(true);
    expect(isGuestBookmarked("lookism")).toBe(true);
    expect(listGuestBookmarks()[0]).toMatchObject({ slug: "lookism", title: "Lookism", chapterLabel: "Ch. 638" });
    expect(toggleGuestBookmark({ slug: "lookism", title: "Lookism" })).toBe(false);
    expect(isGuestBookmarked("lookism")).toBe(false);
    expect(listGuestBookmarks()).toEqual([]);
  });

  it("lists newest first and removes/clears", () => {
    toggleGuestBookmark({ slug: "a", title: "A" });
    toggleGuestBookmark({ slug: "b", title: "B" });
    expect(listGuestBookmarks().map((e) => e.slug)).toEqual(["b", "a"]);
    removeGuestBookmark("b");
    expect(listGuestBookmarks().map((e) => e.slug)).toEqual(["a"]);
    clearGuestBookmarks();
    expect(listGuestBookmarks()).toEqual([]);
  });

  it("ignores corrupt storage", () => {
    store.set("kuromanga:bookmarks", "{broken");
    expect(listGuestBookmarks()).toEqual([]);
    store.set("kuromanga:bookmarks", JSON.stringify([{ slug: 1 }, { slug: "ok", title: "OK", addedAt: "2026-01-01" }]));
    expect(listGuestBookmarks().map((e) => e.slug)).toEqual(["ok"]);
  });
});
