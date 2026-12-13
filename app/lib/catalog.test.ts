import { describe, expect, it } from "vitest";
import {
  canonicalChapterCount, chapterMatchesQuery, dedupeChapters, filterSortCatalog, genreHref, genresWithResults, normalizeStatus,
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
    expect(filterSortCatalog([...rows], base).map((r) => r.title)).toEqual(["Alpha", "Beta"]); // equal dates: title tiebreak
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
    // Unparseable raw strings are hidden, not echoed as a date.
    expect(relativeChapterTime("kemarin-ish", now))
      .toEqual({ label: undefined, isNew: false });
    expect(relativeChapterTime("32 Des 2026", now).label).toBeUndefined();
    expect(relativeChapterTime("2026-02-30", now).label).toBeUndefined();
    expect(relativeChapterTime("1970-01-01T00:00:00Z", now).label).toBeUndefined();
    expect(relativeChapterTime("kemarin", now).label).toBe("1 hari lalu");
    // Future: small skew = just out; real future = scheduled, with year.
    expect(relativeChapterTime("2026-12-12T18:00:00Z", now))
      .toEqual({ label: "baru saja", isNew: true });
    const future = relativeChapterTime("2027-01-20T00:00:00Z", now);
    expect(future.isNew).toBe(false);
    expect(future.label).toMatch(/^Rilis .*2027/);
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

describe("catalog q search + chapter dedupe", () => {
  it("q matches genre/author/artist like search, ranked title>genre>person", () => {
    const rows = [
      row("Person Match", { chapters: [ch(1)], author: "Martial Kim", artist: "Solo Pen" }),
      row("Genre Match", { chapters: [ch(1)], genres: [{ name: "Martial Arts" }] }),
      row("Martial Title", { chapters: [ch(1)] }),
      row("No Match", { chapters: [ch(1)], author: "Someone Else" }),
    ];
    const base = parseCatalogFilters(new URLSearchParams());
    // Slug spelling of the genre matches too; rank beats recency order.
    expect(filterSortCatalog([...rows], { ...base, q: "martial-arts" }).map((r) => r.title))
      .toEqual(["Genre Match"]);
    expect(filterSortCatalog([...rows], { ...base, q: "martial" }).map((r) => r.title))
      .toEqual(["Martial Title", "Genre Match", "Person Match"]);
    expect(filterSortCatalog([...rows], { ...base, q: "solo pen" }).map((r) => r.title))
      .toEqual(["Person Match"]);
  });

  it("dedupes chapters by slug and same-number variants, keeps first", () => {
    const list = [
      { slug: "x-chapter-10-2", title: "Chapter 10" },
      { slug: "x-chapter-10" },
      { slug: "X-Chapter-10/" },
      { slug: "x-chapter-10-5", title: "Chapter 10.5" },
      { slug: "x-prologue" },
      { slug: "x-prologue" },
      { slug: "x-chapter-9" },
    ];
    expect(dedupeChapters(list).map((c) => c.slug))
      .toEqual(["x-chapter-10-2", "x-chapter-10-5", "x-prologue", "x-chapter-9"]);
    // Count surface uses the deduped list.
    expect(canonicalChapterCount(row("Dup", { chapters: list }))).toBe(4);
  });
  it("chapter search exact numeric, decimal comma", () => {
    const chs = [{ slug: "x-chapter-1" }, { slug: "x-chapter-10" }, { slug: "x-chapter-10-5", title: "Chapter 10.5" }, { slug: "x-chapter-100" }];
    expect(chs.filter((c) => chapterMatchesQuery(c, "1")).map((c) => c.slug)).toEqual(["x-chapter-1"]);
    expect(chs.filter((c) => chapterMatchesQuery(c, "10,5")).map((c) => c.slug)).toEqual(["x-chapter-10-5"]);
    expect(chs.filter((c) => chapterMatchesQuery(c, "ch 10")).map((c) => c.slug)).toEqual(["x-chapter-10"]);
    // Partial decimal while typing; full decimal stays exact.
    const dec = [...chs, { slug: "x-chapter-10-55", title: "Chapter 10.55" }, { slug: "x-chapter-2-5", title: "Chapter 2.5" }];
    expect(dec.filter((c) => chapterMatchesQuery(c, "10.")).map((c) => c.slug)).toEqual(["x-chapter-10-5", "x-chapter-10-55"]);
    expect(dec.filter((c) => chapterMatchesQuery(c, ",5")).map((c) => c.slug)).toEqual(["x-chapter-10-5", "x-chapter-2-5"]);
    expect(dec.filter((c) => chapterMatchesQuery(c, "10,5")).map((c) => c.slug)).toEqual(["x-chapter-10-5"]);
  });
  it("equal sort keys tiebreak deterministically for pagination", () => {
    const rows = ["Charlie", "alpha", "Bravo"].map((t) =>
      row(t, { chapters: [{ slug: "x-chapter-1", date: "2026-12-01" }], rating: "8.0" }));
    const base = parseCatalogFilters(new URLSearchParams());
    for (const sort of ["latest", "rating", "chapters", "az"] as const)
      expect(filterSortCatalog([...rows].reverse(), { ...base, sort }).map((r) => r.title))
        .toEqual(["alpha", "Bravo", "Charlie"]);
  });
  it("latest snapshot stable: sync touch + future date do not reshuffle", () => {
    const base = parseCatalogFilters(new URLSearchParams());
    const mk = (sync: string) => [
      row("Beta", { chapters: [{ slug: "b-chapter-1", date: new Date(Date.now() + 30 * 86_400_000).toISOString() }], rating: "8.0" }, sync),
      row("Alpha", { chapters: [{ slug: "a-chapter-1", date: "2 jam lalu" }], rating: "8.0" }, "2026-01-01T00:00:00Z"),
      row("Gamma", { chapters: [{ slug: "g-chapter-1", date: "2020-01-01" }], rating: "8.0" }, sync),
    ];
    // Future-dated = scheduled, sorts last; exact timestamps order rest.
    // Re-syncing (updatedAt bump) must not change any sort order.
    for (const sort of ["latest", "rating", "chapters"] as const) {
      const before = filterSortCatalog(mk("2026-01-01T00:00:00Z"), { ...base, sort }).map((r) => r.title);
      const after = filterSortCatalog(mk("2026-12-13T00:00:00Z"), { ...base, sort }).map((r) => r.title);
      expect(after).toEqual(before);
    }
    expect(filterSortCatalog(mk("2026-12-13T00:00:00Z"), base).map((r) => r.title))
      .toEqual(["Alpha", "Gamma", "Beta"]);
    const sameDay = [
      row("Pagi", { chapters: [{ slug: "p-chapter-1", date: "2026-12-01T08:00:00Z" }] }),
      row("Malam", { chapters: [{ slug: "m-chapter-1", date: "2026-12-01T20:00:00Z" }] }),
    ];
    expect(filterSortCatalog(sameDay, base).map((r) => r.title)).toEqual(["Malam", "Pagi"]);
  });
  it("latest sort by chapter date, not sync updatedAt; alt title q", () => {
    const rows = [
      row("Old Resynced", { chapters: [{ slug: "x-chapter-5", date: "2026-01-01" }], otherTitle: "Judul Lain" }, "2026-12-12T00:00:00Z"),
      row("Fresh", { chapters: [{ slug: "y-chapter-9", date: "2026-12-11" }] }, "2026-12-01T00:00:00Z"),
    ];
    const base = parseCatalogFilters(new URLSearchParams());
    expect(filterSortCatalog([...rows], base).map((r) => r.title)).toEqual(["Fresh", "Old Resynced"]);
    expect(filterSortCatalog([...rows], { ...base, q: "judul lain" }).map((r) => r.title)).toEqual(["Old Resynced"]);
  });
});
