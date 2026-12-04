import { describe, expect, it } from "vitest";
import { normalizeSearchQuery } from "./search-query";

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
