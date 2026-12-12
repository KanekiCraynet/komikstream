import { describe, expect, it } from "vitest";
import { sitemapUrls, sitemapXml, type SitemapRow } from "./sitemap";

const row = (slug: string, chapters: object[]): SitemapRow => ({
  slug,
  title: slug,
  updatedAt: new Date("2026-12-12T00:00:00Z"),
  genres: [],
  chapters: [{ chapters }],
  komikChapters: [],
  _count: { komikChapters: 0 },
});

describe("sitemap", () => {
  it("excludes chapterless series, keeps readable ones", () => {
    const urls = sitemapUrls(
      [
        row("lookism", [{ slug: "lookism-chapter-638" }]),
        row("the-greatest-estate-developer", []),
      ],
      [{ slug: "action", name: "Action" }],
      "https://kuromanga.id",
    );
    const locs = urls.map((u) => u.loc);
    expect(locs).toContain("https://kuromanga.id/manga/lookism");
    expect(locs).not.toContain("https://kuromanga.id/manga/the-greatest-estate-developer");
    expect(locs).toContain("https://kuromanga.id/");
    expect(locs).toContain("https://kuromanga.id/manga?genre=action");
    expect(urls.find((u) => u.loc.endsWith("/lookism"))?.lastmod).toBe("2026-12-12");
  });

  it("escapes XML in locations", () => {
    expect(sitemapXml([{ loc: "https://kuromanga.id/manga?a=1&b=<2>" }]))
      .toContain("a=1&amp;b=&lt;2&gt;");
  });
});
