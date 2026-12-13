import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearGuestHistory, getChapterPage, listGuestHistory, removeGuestHistory, setChapterPage } from "./progress";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
});

describe("guest history", () => {
  beforeEach(() => store.clear());

  it("records title/label on open and lists newest first", () => {
    setChapterPage("lookism-chapter-638", 0, { title: "Lookism", chapterLabel: "Chapter 638", detailHref: "/manga/lookism" });
    setChapterPage("wind-breaker-chapter-556", 3, { title: "Wind Breaker", chapterLabel: "Chapter 556" });
    const list = listGuestHistory();
    expect(list.map((e) => e.chapterId)).toEqual(["wind-breaker-chapter-556", "lookism-chapter-638"]);
    expect(list[1]).toMatchObject({ title: "Lookism", chapterLabel: "Chapter 638", page: 0 });
    expect(getChapterPage("wind-breaker-chapter-556")).toBe(3);
  });

  it("keeps display meta when only the page updates", () => {
    setChapterPage("a-chapter-1", 0, { title: "A", chapterLabel: "Chapter 1" });
    setChapterPage("a-chapter-1", 5);
    expect(listGuestHistory()[0]).toMatchObject({ title: "A", page: 5 });
  });

  it("stores totalPages and keeps it on page-only updates", () => {
    setChapterPage("a-chapter-1", 2, { title: "A", totalPages: 20 });
    setChapterPage("a-chapter-1", 9);
    expect(listGuestHistory()[0]).toMatchObject({ page: 9, totalPages: 20 });
  });

  it("reads pre-totalPages entries unchanged (backward compatible)", () => {
    store.set("komikstream_progress", JSON.stringify([
      { chapterId: "old-chapter-1", page: 4, updatedAt: "2026-01-01T00:00:00.000Z", title: "Old" },
      { chapterId: "bad-chapter-1", page: "x", updatedAt: "2026-01-02T00:00:00.000Z" },
    ]));
    const list = listGuestHistory();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ chapterId: "old-chapter-1", page: 4, title: "Old" });
    expect(list[0].totalPages).toBeUndefined();
  });

  it("removes and clears", () => {
    setChapterPage("a-chapter-1", 0);
    setChapterPage("b-chapter-2", 0);
    removeGuestHistory("a-chapter-1");
    expect(listGuestHistory().map((e) => e.chapterId)).toEqual(["b-chapter-2"]);
    clearGuestHistory();
    expect(listGuestHistory()).toEqual([]);
  });
});
