import { describe, expect, it } from "vitest";
import { assignChapterNumbers, canonicalChapterKey, canonicalLatestChapterId, chapterLabel, chapterLabelShort, formatRating, isCanonicalChapterId, isUuidChapterId, latestChapter } from "./chapter-label";

describe("chapterLabel", () => {
  it("parses slug chapter number", () => {
    expect(chapterLabel("disastrous-necromancer-chapter-261")).toBe("Chapter 261");
    expect(chapterLabelShort("x-chapter-12.5")).toBe("Ch. 12,5");
    expect(chapterLabel("Chapter 7")).toBe("Chapter 7");
    expect(chapterLabelShort("Chapter 12,5")).toBe("Ch. 12,5");
    expect(chapterLabelShort("x-chapter-12-5")).toBe("Ch. 12,5");
    expect(chapterLabelShort(["Chapter 10", "x-chapter-10-2"])).toBe("Ch. 10");
  });
  it("never shows UUID/cuid", () => {
    expect(chapterLabel("0ee5001f-242f-439a-838b-1505a1a49cb7")).toBe("Chapter terbaru");
    expect(chapterLabel("clxyz1234567890abcdefghij")).toBe("Chapter terbaru");
    expect(chapterLabel(undefined)).toBe("Chapter terbaru");
    expect(chapterLabel("some-slug")).toBe("Chapter terbaru");
  });
});

describe("chapter numbering", () => {
  it("slug number beats bare title, leading zeros stripped", () => {
    expect(chapterLabel(["Wind Breaker", "wind-breaker-chapter-559"])).toBe("Chapter 559");
    expect(chapterLabel("x-chapter-00")).toBe("Chapter 0");
  });
  it("index from oldest when no numbers, latest is max", () => {
    const list = [{ slug: "a" }, { slug: "b" }, { slug: "c" }];
    expect(assignChapterNumbers(list).map((c) => c.number)).toEqual([3, 2, 1]);
    expect(latestChapter(list)?.slug).toBe("a");
    const mixed = [{ slug: "x-chapter-1" }, { slug: "x-chapter-3865" }];
    expect(latestChapter(mixed)?.number).toBe(3865);
    expect(assignChapterNumbers([{ slug: "x-chapter-10-5", number: 10.5 }])[0].number).toBe(10.5);
  });
  it("rating one decimal", () => {
    expect(formatRating("9")).toBe("9,0");
    expect(formatRating("8.75")).toBe("8,8");
    expect(formatRating("8,8")).toBe("8,8");
    expect(formatRating("-")).toBeUndefined();
    expect(formatRating("85")).toBe("8,5");
    expect(formatRating("100")).toBe("10,0");
    expect(formatRating("101")).toBeUndefined();
    expect(formatRating("0")).toBeUndefined();
  });
});

describe("canonical chapter ids", () => {
  const uuid = "a6811f46-ed2a-4879-ac91-825a988d54d2";
  it("UUID placeholder is not canonical (Sanka slug is <slug>-chapter-<n>)", () => {
    expect(isUuidChapterId(uuid)).toBe(true);
    expect(isCanonicalChapterId(uuid)).toBe(false);
    expect(isCanonicalChapterId("wind-breaker-chapter-556")).toBe(true);
    expect(isCanonicalChapterId("643859-academys-genius-swordmaster-chapter-166")).toBe(true);
    expect(isCanonicalChapterId("clxyz1234567890abcdefghij")).toBe(false);
    expect(isCanonicalChapterId("")).toBe(false);
    expect(isCanonicalChapterId(undefined)).toBe(false);
  });
  it("resolution target = latest canonical, UUID rows ignored", () => {
    expect(canonicalLatestChapterId([uuid, "x-chapter-2", "x-chapter-10"])).toBe("x-chapter-10");
    expect(canonicalLatestChapterId([uuid])).toBeUndefined();
    expect(canonicalLatestChapterId([])).toBeUndefined();
  });
});

describe("canonicalChapterKey", () => {
  it("collapses prefix/case/zeros/decimal variants", () => {
    expect(canonicalChapterKey("643859-Academys-Genius-chapter-001")).toBe("academys-genius-chapter-1");
    expect(canonicalChapterKey("x-chapter-10-5")).toBe(canonicalChapterKey("x-chapter-10.50"));
    expect(canonicalChapterKey("x-chapter-2")).not.toBe(canonicalChapterKey("x-chapter-3"));
  });
});
