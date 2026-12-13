import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearGuestHistory, dedupeSeries, findSeriesResume, getChapterPage, getChapterRatio, isCompletedProgress, listGuestHistory, mergeCanonicalHistory, removeGuestHistory, restoreGuestHistory, setChapterPage } from "./progress";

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

  it("ratio, dedupe duplicates/series, undo restore", () => {
    store.set("komikstream_progress", JSON.stringify([
      { chapterId: "a-chapter-1", page: 1, updatedAt: "2026-01-01T00:00:00Z", title: "A", detailHref: "/manga/a" },
      { chapterId: "a-chapter-1", page: 4, ratio: 0.5, updatedAt: "2026-01-02T00:00:00Z", title: "A", detailHref: "/manga/a" },
      { chapterId: "a-chapter-2", page: 0, updatedAt: "2026-01-03T00:00:00Z", title: "A", detailHref: "/manga/a" },
    ]));
    expect(listGuestHistory()).toHaveLength(2);
    expect(getChapterRatio("a-chapter-1")).toBe(0.5);
    expect(dedupeSeries(listGuestHistory())).toHaveLength(1);
    const removed = listGuestHistory()[0];
    removeGuestHistory(removed.chapterId);
    restoreGuestHistory([removed]);
    expect(listGuestHistory().map((e) => e.chapterId)).toContain(removed.chapterId);
  });
  it("backfills slug titles/detailHref/label and persists", () => {
    store.set("komikstream_progress", JSON.stringify([
      { chapterId: "643859-academys-genius-swordmaster-chapter-166", page: 2, updatedAt: "2026-01-01T00:00:00Z" },
      { chapterId: "solo-leveling-chapter-10-5", page: 0, updatedAt: "2026-01-02T00:00:00Z", title: "solo leveling" },
      { chapterId: "lookism-chapter-1", page: 0, updatedAt: "2026-01-03T00:00:00Z", title: "Lookism" },
    ]));
    const list = listGuestHistory();
    expect(list[2]).toMatchObject({ title: "Academys Genius Swordmaster", detailHref: "/manga/academys-genius-swordmaster", chapterLabel: "Chapter 166" });
    expect(list[1]).toMatchObject({ title: "Solo Leveling", chapterLabel: "Chapter 10,5" });
    expect(list[0].title).toBe("Lookism");
    expect(store.get("komikstream_progress")).toContain("Academys Genius Swordmaster");
  });
  it("dedupes slug variants of one chapter, newest wins", () => {
    store.set("komikstream_progress", JSON.stringify([
      { chapterId: "643859-academys-genius-chapter-001", page: 1, updatedAt: "2026-01-01T00:00:00Z" },
      { chapterId: "academys-genius-chapter-1", page: 7, updatedAt: "2026-01-02T00:00:00Z" },
    ]));
    const list = listGuestHistory();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ chapterId: "academys-genius-chapter-1", page: 7 });
    expect(getChapterPage("643859-academys-genius-chapter-1")).toBe(7);
    removeGuestHistory("643859-academys-genius-chapter-001");
    expect(listGuestHistory()).toEqual([]);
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

describe("mergeCanonicalHistory", () => {
  it("DB title wins when resolved; unresolved keeps local title", () => {
    const entries = [
      { chapterId: "643859-academys-genius-swordmaster-chapter-166", page: 3, updatedAt: "2026-12-13", title: "Academys Genius Swordmaster" },
      { chapterId: "gone-chapter-1", page: 0, updatedAt: "2026-12-12", title: "Judul Lokal" },
    ];
    const merged = mergeCanonicalHistory(entries, [
      { chapterId: "academys-genius-swordmaster-chapter-166", title: "Academy’s Genius Swordmaster", detailHref: "/manga/academys-genius-swordmaster", totalPages: 42 },
      { chapterId: "gone-chapter-1", title: "Gone" },
    ]);
    expect(merged[0]).toMatchObject({ title: "Academy’s Genius Swordmaster", totalPages: 42, page: 3 });
    expect(merged[1].title).toBe("Judul Lokal");
  });
});

describe("of-the variants + furthest progress", () => {
  it("dedupes return-of vs return-of-the history", () => {
    store.set("komikstream_progress", JSON.stringify([
      { chapterId: "return-of-frozen-player-chapter-10", page: 1, updatedAt: "2026-01-01T00:00:00Z" },
      { chapterId: "return-of-the-frozen-player-chapter-10", page: 5, updatedAt: "2026-01-02T00:00:00Z" },
    ]));
    expect(listGuestHistory()).toHaveLength(1);
    expect(getChapterPage("return-of-frozen-player-chapter-10")).toBe(5);
  });
  it("continue picks furthest chapter, not most recent re-read", () => {
    const list = [
      { chapterId: "a-chapter-1", page: 9, totalPages: 10, updatedAt: "2026-01-03", title: "A" },
      { chapterId: "a-chapter-100", page: 2, totalPages: 20, updatedAt: "2026-01-01", title: "A" },
    ];
    expect(dedupeSeries(list)[0].chapterId).toBe("a-chapter-100");
    expect(findSeriesResume(list, "a", "A")?.chapterId).toBe("a-chapter-100");
    expect(isCompletedProgress(list[0])).toBe(true);
    expect(isCompletedProgress(list[1])).toBe(false);
  });
});

describe("series dedupe title-case variants", () => {
  it("merges case/slug variants, newest first wins", () => {
    const list = [
      { chapterId: "reincarnation-of-suicidal-battle-god-chapter-101-5", page: 1, updatedAt: "2", title: "Reincarnation Of Suicidal Battle God" },
      { chapterId: "reincarnation-of-suicidal-battle-god-chapter-101", page: 0, updatedAt: "1", title: "Reincarnation of Suicidal Battle God", detailHref: "/manga/reincarnation-of-suicidal-battle-god" },
    ];
    expect(dedupeSeries(list)).toHaveLength(1);
    expect(dedupeSeries(list)[0].chapterId).toContain("101-5");
  });
});
