import { describe, expect, it } from "vitest";
import { normalizeSearchQuery, searchRank } from "./search-query";

describe("normalizeSearchQuery", () => {
  it("returns an empty, non-tooShort query for missing/blank input", () => {
    expect(normalizeSearchQuery(null)).toEqual({ query: "", tooShort: false });
    expect(normalizeSearchQuery("   ")).toEqual({ query: "", tooShort: false });
  });

  it("flags a 1-character query as too short", () => {
    expect(normalizeSearchQuery("a")).toEqual({ query: "a", tooShort: true });
    expect(normalizeSearchQuery(" a ")).toEqual({ query: "a", tooShort: true });
  });

  it("accepts a 2-character query and trims surrounding whitespace", () => {
    expect(normalizeSearchQuery("  ab  ")).toEqual({
      query: "ab",
      tooShort: false,
    });
  });

  it("caps the query at 100 characters", () => {
    const long = "x".repeat(150);
    const { query, tooShort } = normalizeSearchQuery(long);
    expect(query).toBe("x".repeat(100));
    expect(tooShort).toBe(false);
  });

  it("respects a custom max length", () => {
    expect(normalizeSearchQuery("abcdef", 3)).toEqual({
      query: "abc",
      tooShort: false,
    });
  });
});

describe("searchRank genre/author match", () => {
  const item = { title: "Solo Leveling", otherTitle: "Na Honjaman Level Up", author: "Chugong", artist: "REDICE", genres: ["Action", "martial-arts"] };
  it("matches genre name and slug spelling", () => {
    expect(searchRank(item, "action")).toBe(1);
    expect(searchRank(item, "Martial Arts")).toBe(1);
    expect(searchRank(item, "martial-arts")).toBe(1);
  });
  it("title outranks genre, author matches, miss is -1", () => {
    expect(searchRank(item, "solo")).toBe(0);
    expect(searchRank(item, "honjaman")).toBe(0);
    expect(searchRank(item, "chugong")).toBe(2);
    expect(searchRank(item, "romance")).toBe(-1);
  });
});
