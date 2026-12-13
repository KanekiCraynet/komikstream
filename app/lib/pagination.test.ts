import { describe, expect, it } from "vitest";
import {
  offsetForPage,
  pageCount,
  pageHref,
  pageWindow,
  parsePage,
  canonicalPageUrl,
} from "./pagination";

describe("parsePage", () => {
  it("returns 1 for missing, empty, non-numeric, zero and negative input", () => {
    expect(parsePage(null)).toBe(1);
    expect(parsePage(undefined)).toBe(1);
    expect(parsePage("")).toBe(1);
    expect(parsePage("abc")).toBe(1);
    expect(parsePage("0")).toBe(1);
    expect(parsePage("-3")).toBe(1);
  });

  it("parses a plain page number and floors decimals", () => {
    expect(parsePage("2")).toBe(2);
    expect(parsePage("2.9")).toBe(2);
  });

  it("clamps to the last page when a page count is given", () => {
    expect(parsePage("99", 5)).toBe(5);
    expect(parsePage("5", 5)).toBe(5);
    expect(parsePage("3", 5)).toBe(3);
  });

  it("does not clamp when there are no pages yet", () => {
    expect(parsePage("7", 0)).toBe(7);
  });
});

describe("pageCount", () => {
  it("rounds up partial pages and returns 0 when empty", () => {
    expect(pageCount(0, 20)).toBe(0);
    expect(pageCount(1, 20)).toBe(1);
    expect(pageCount(20, 20)).toBe(1);
    expect(pageCount(21, 20)).toBe(2);
    expect(pageCount(60, 30)).toBe(2);
  });

  it("rejects a page size below 1", () => {
    expect(() => pageCount(10, 0)).toThrow();
  });
});

describe("offsetForPage", () => {
  it("returns the Prisma skip for 1-based pages", () => {
    expect(offsetForPage(1, 20)).toBe(0);
    expect(offsetForPage(2, 20)).toBe(20);
    expect(offsetForPage(3, 30)).toBe(60);
  });

  it("never goes below 0", () => {
    expect(offsetForPage(0, 20)).toBe(0);
    expect(offsetForPage(-2, 20)).toBe(0);
  });
});

describe("pageHref", () => {
  it("keeps existing params and sets the page key", () => {
    expect(
      pageHref(new URLSearchParams("genre=action&page=1"), "page", 3),
    ).toBe("?genre=action&page=3");
    // Canonical page 1: no param.
    expect(pageHref(new URLSearchParams("genre=action&page=3"), "page", 1)).toBe("?genre=action");
  });

  it("adds the page key when absent", () => {
    expect(pageHref(new URLSearchParams("q=one+piece"), "page", 2)).toBe(
      "?q=one+piece&page=2",
    );
  });

  it("works with an empty param set", () => {
    expect(pageHref(new URLSearchParams(), "latestPage", 2)).toBe(
      "?latestPage=2",
    );
  });
});

describe("pageWindow", () => {
  it("ellipsis gaps", () => {
    expect(pageWindow(1, 3)).toEqual([1, 2, 3]);
    expect(pageWindow(5, 20)).toEqual([1, "…", 4, 5, 6, "…", 20]);
    expect(pageWindow(20, 20)).toEqual([1, "…", 19, 20]);
  });
});

describe("canonicalPageUrl", () => {
  const u = (q: string) => new URL(`https://kuromanga.id/manga${q}`);
  it("strips page=1/invalid, clamps overflow, collapses dupes", () => {
    expect(canonicalPageUrl(u("?page=1"), "page", 5)).toBe("/manga");
    expect(canonicalPageUrl(u("?genre=action&page=abc"), "page", 5)).toBe("/manga?genre=action");
    expect(canonicalPageUrl(u("?page=99"), "page", 5)).toBe("/manga?page=5");
    expect(canonicalPageUrl(u("?page=02&page=3"), "page", 5)).toBe("/manga?page=2");
    expect(canonicalPageUrl(u("?page=2"), "page", 5)).toBeNull();
    expect(canonicalPageUrl(u(""), "page", 5)).toBeNull();
  });
});
