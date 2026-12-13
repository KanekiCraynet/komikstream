import { describe, expect, it } from "vitest";
import {
  canonicalChapterCount, filterSortCatalog, genreHref, genresWithResults, normalizeStatus,
  parseCatalogFilters, relativeChapterTime,
} from "./catalog";

const row = (title: string, meta: object, updatedAt = "2026-12-12T00:00:00Z") => ({
  title, updatedAt, genres: [], chapters: [meta],
  komikChapters: [], _count: { komikChapters: 0 },
});
const ch = (n: number) => ({ slug: `x-chapter-${n}` });

describe("catalog", () => {
  it("hides zero-canonical series, counts metadata chapters", () => {
    expect(canonicalChapterCount(row("Empty", { chapters: [] }))).toBe(0);
    expect(canonicalChapterCount(row("Uuid", {
      chapters: [{ slug: "a6811f46-ed2a-4879-ac91-825a988d54d2" }],
    }))).toBe(0);
    expect(canonicalChapterCount(row("Full", { chapters: [ch(1), ch(2)] }))).toBe(2);
    const dbOnly = { ...row("Db", {}), komikChapters: [{ chapterId: "db-chapter-9" }],
      _count: { komikChapters: 9 } };
    expect(canonicalChapterCount(dbOnly)).toBe(9);
  });

  it("filters q/status/type and sorts", () => {
    const rows = [
      row("Beta", { chapters: [ch(1)], rating: "9.0", status: "Ongoing", type: "Manhwa" }),
      row("Alpha", { chapters: [ch(1), ch(2), ch(3)], rating: "7.0", status: "Tamat", type: "Manga" }),
      row("Ghost", { chapters: [], rating: "10", status: "Berjalan", type: "Manhwa" }),
    ];
    const base = parseCatalogFilters(new URLSearchParams());
    expect(filterSortCatalog([...rows], base).map((r) => r.title)).toEqual(["Beta", "Alpha"]);
    expect(filterSortCatalog([...rows], { ...base, sort: "az" }).map((r) => r.title))
      .toEqual(["Alpha", "Beta"]);
    expect(filterSortCatalog([...rows], { ...base, sort: "chapters" })[0].title).toBe("Alpha");
    expect(filterSortCatalog([...rows], { ...base, status: "completed" }).map((r) => r.title))
      .toEqual(["Alpha"]);
    expect(filterSortCatalog([...rows], { ...base, type: "manhwa", q: "bet" }).map((r) => r.title))
      .toEqual(["Beta"]);
    expect(normalizeStatus("Berjalan")).toBe("ongoing");
    expect(parseCatalogFilters(new URLSearchParams("sort=bogus&status=x")).sort).toBe("latest");
  });

  it("relative time and Baru window", () => {
    const now = new Date("2026-12-12T12:00:00Z").getTime();
    expect(relativeChapterTime("2026-12-12T10:00:00Z", now))
      .toEqual({ label: "2 jam lalu", isNew: true });
    expect(relativeChapterTime("3 hari lalu", now).isNew).toBe(false);
    expect(relativeChapterTime("10 Des 2026", now).label).toContain("hari lalu");
    expect(relativeChapterTime("kemarin-ish", now))
      .toEqual({ label: "kemarin-ish", isNew: false });
    // >30d absolute date shows the date; relative-only stays normalized.
    expect(relativeChapterTime("2026-10-01T00:00:00Z", now).label).toMatch(/2026/);
    expect(relativeChapterTime("11 bulan yang lalu", now).label).toBe("11 bulan lalu");
    expect(relativeChapterTime("1 tahun yang lalu", now).label).toBe("1 tahun lalu");
  });
  it("genres with zero readable results are hidden", () => {
    const rows = [
      row("Full", { chapters: [ch(1)], genres: [{ name: "Action" }] }),
      row("Empty", { chapters: [], genres: [{ name: "Ghost" }] }),
    ];
    expect(genresWithResults(rows).map((g) => g.name)).toEqual(["Action"]);
  });
    it("genre chip preserves filters, resets page", () => {
    const params = new URLSearchParams("genre=action&sort=rating&status=ongoing&type=manhwa&q=knight&page=3");
    expect(genreHref(params, "romance")).toBe("/manga?q=knight&sort=rating&status=ongoing&type=manhwa&genre=romance");
    expect(genreHref(params, null)).toBe("/manga?q=knight&sort=rating&status=ongoing&type=manhwa");
    expect(genreHref(new URLSearchParams(), "action")).toBe("/manga?genre=action");
    expect(genreHref(new URLSearchParams(), null)).toBe("/manga");
    // Combined filters + slug variant: canonical genre, filters kept.
    const combined = new URLSearchParams("sort=rating&status=ongoing&type=manhwa");
    expect(genreHref(combined, "Martial Arts"))
      .toBe("/manga?sort=rating&status=ongoing&type=manhwa&genre=martial-arts");
    expect(parseCatalogFilters(new URLSearchParams("genre=Martial_Arts&sort=rating")).genre)
      .toBe("martial-arts");
  });
});
