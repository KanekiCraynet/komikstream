import { describe, expect, it } from "vitest";
import { cleanPersonName, extractGenres, genreSlugify, hasGenre, mergeMetadata, metadataChapters, ratingOf, slimMetadata } from "./manga-types";

describe("extractGenres", () => {
  it("dedupes and sorts {name,slug} objects", () => {
    expect(
      extractGenres([
        { name: "Action", slug: "action" },
        { name: "Fantasy", slug: "fantasy" },
        { name: "Action", slug: "action" },
      ]),
    ).toEqual([
      { name: "Action", slug: "action" },
      { name: "Fantasy", slug: "fantasy" },
    ]);
  });

  it("collects nested genres under metadata[0].genres", () => {
    expect(
      extractGenres([
        {
          genres: [
            { title: "Romance", slug: "romance" },
            { name: "Drama", slug: "drama" },
          ],
        },
      ]),
    ).toEqual([
      { name: "Drama", slug: "drama" },
      { name: "Romance", slug: "romance" },
    ]);
  });

  it("drops comic types and derives a slug from a plain name", () => {
    expect(extractGenres(["Manhwa", "Manga", "Manhua", "Slice of Life"])).toEqual([
      { name: "Slice of Life", slug: "slice-of-life" },
    ]);
  });

  it("drops comic types given as {name,slug} objects", () => {
    expect(
      extractGenres([
        { name: "Manhwa", slug: "manhwa" },
        { name: "Action", slug: "action" },
      ]),
    ).toEqual([{ name: "Action", slug: "action" }]);
  });

  it("returns [] for empty or malformed input", () => {
    expect(extractGenres([])).toEqual([]);
    expect(extractGenres(null)).toEqual([]);
    expect(extractGenres("Action")).toEqual([]);
  });
});

describe("mergeMetadata", () => {
  it("normalizes backup keys and empty chapters values do not erase genres metadata", () => {
    expect(
      mergeMetadata(
        [{ synopsis: "", description: "Sinopsis lama", score: 8.5, authors: "A" }],
        [{ synopsis: "Dari genres", rating: "9.0" }],
      ),
    ).toMatchObject({ synopsis: "Sinopsis lama", rating: "8,5", author: "A" });
    expect(mergeMetadata([{ synopsis: "" }], [{ synopsis: "Dari genres" }]).synopsis).toBe("Dari genres");
  });
});

import { cleanSynopsis, latinAltTitle } from "./manga-types";
describe("synopsis/alt cleanup", () => {
  it("strips template prefix", () => {
    expect(cleanSynopsis("Manhwa Wind Breaker yang dibuat oleh komikus bernama Jo Yong Seok ini bercerita tentang Jay bersepeda.")).toBe("Jay bersepeda.");
  });
  it("keeps latin alt titles only", () => {
    expect(latinAltTitle("Ветролом, Wind Breaker, 윈드 브레이커")).toBe("Wind Breaker");
  });
});

describe("slimMetadata stored path", () => {
  it("cleans template synopsis and alt titles in serialized head", () => {
    const out = slimMetadata([{ synopsis: "Baca komik Wind Breaker bahasa Indonesia yang dibuat oleh Jo Yong Seok ini bercerita tentang Jay.", otherTitle: "Ветролом / Wind Breaker / 윈드 브레이커", chapters: [] }]) as any[];
    expect(out[0].synopsis).toBe("Jay.");
    expect(out[0].otherTitle).toBe("Wind Breaker");
  });
});

describe("metadataChapters UUID placeholders", () => {
  it("drops UUID chapter slugs, keeps canonical", () => {
    const chapters = [{ chapters: [
      { slug: "a6811f46-ed2a-4879-ac91-825a988d54d2" },
      { slug: "x-chapter-3" },
    ]}];
    expect(metadataChapters(chapters).map((c) => c.slug)).toEqual(["x-chapter-3"]);
  });
});

describe("ratingOf (single source: search/catalog/detail)", () => {
  it("chapters blob wins over stale genres blob", () => {
    expect(ratingOf([{ rating: "8.75" }], [{ rating: "6.0" }])).toBe("8,8");
  });
  it("falls back to genres blob when chapters has none", () => {
    expect(ratingOf([{ title: "x" }], [{ rating: 7.5 }])).toBe("7,5");
    expect(ratingOf([], [])).toBeUndefined();
  });
});

describe("cleanPersonName (illustrator/author sanitize)", () => {
  it("strips labels, tags, urls, dupes, placeholders", () => {
    expect(cleanPersonName("Illustrator: <b>Park Tae Jun</b>")).toBe("Park Tae Jun");
    expect(cleanPersonName("DUBU (Redice Studio, DISCIPLES (Redice Studio) [Add, Redice Studio")).not.toContain("[");
    expect(cleanPersonName("DUBU (Redice Studio, DISCIPLES (Redice Studio) [Add, Redice Studio"))
      .toBe("DUBU (Redice Studio), DISCIPLES (Redice Studio)");
    expect(cleanPersonName("Kim Junghyun, Kim Junghyun")).toBe("Kim Junghyun");
    expect(cleanPersonName("Unknown")).toBeUndefined();
    expect(cleanPersonName("-")).toBeUndefined();
    expect(cleanPersonName("https://example.com/artist")).toBeUndefined();
    expect(cleanPersonName("  UMI   &  NARAK ")).toBe("UMI, NARAK");
  });
  it("parse path: illustrator key feeds artist, sanitized", () => {
    const m = mergeMetadata([{ illustrator: "Ilustrator: REDICE STUDIO", author: "Author: Chugong" }]);
    expect(m.artist).toBe("REDICE STUDIO");
    expect(m.author).toBe("Chugong");
    expect(mergeMetadata([{ artist: "Unknown" }]).artist).toBeUndefined();
  });
});

describe("genre slug canonicalization (pill active + filters)", () => {
  it("slugify variants agree", () => {
    expect(genreSlugify("Martial Arts")).toBe("martial-arts");
    expect(genreSlugify("martial_arts")).toBe("martial-arts");
    expect(genreSlugify("/genres/Martial-Arts/")).toBe("martial-arts");
    expect(genreSlugify("Supranatural")).toBe("supernatural");
  });
  it("extractGenres canonical slug regardless of source slug", () => {
    expect(extractGenres([{ name: "Martial Arts", slug: "martialarts" }]))
      .toEqual([{ name: "Martial Arts", slug: "martial-arts" }]);
  });
  it("hasGenre accepts canonical, variant, and legacy source slug", () => {
    const row = { genres: [{ genres: [{ name: "Martial Arts", slug: "martialarts" }] }], chapters: [] };
    expect(hasGenre(row, "martial-arts")).toBe(true);
    expect(hasGenre(row, "Martial Arts")).toBe(true);
    expect(hasGenre(row, "martialarts")).toBe(true);
    expect(hasGenre(row, "romance")).toBe(false);
  });
});

describe("cleanPersonName scraper junk", () => {
  it("strips repeated labels, entities, underscores, boilerplate", () => {
    expect(cleanPersonName("Illustrator: Illustrator: Park_Tae_Jun")).toBe("Park Tae Jun");
    expect(cleanPersonName("Art by: REDICE &amp; UMI")).toBe("REDICE, UMI");
    expect(cleanPersonName(["Chugong", "Chugong"])).toBe("Chugong");
    expect(cleanPersonName("Unknown, N/A")).toBeUndefined();
    expect(mergeMetadata([{ illustrator: ["A", "B"] }]).artist).toBe("A, B");
  });
});

describe("metadata normalize + slim latest", () => {
  it("status/type/release Indonesian canonical, genre slug dedupe", () => {
    const meta = mergeMetadata([{ status: "Ongoing", type: "manhwa", release: "Mar 2018", genres: [{ name: "Martial Arts" }, { name: "martial-arts" }] }]);
    expect(meta).toMatchObject({ status: "Berjalan", type: "Manhwa", release: "2018" });
    expect(extractGenres([{ name: "Martial Arts" }, { name: "martial-arts" }])).toHaveLength(1);
  });
  it("slim keeps latest chapters from ascending list", () => {
    const slim = slimMetadata([{ chapters: [{ slug: "x-chapter-1" }, { slug: "x-chapter-9" }, { slug: "x-chapter-5" }] }], 2) as any[];
    expect(slim[0].chapters.map((c: any) => c.slug)).toEqual(["x-chapter-9", "x-chapter-5"]);
  });
});
