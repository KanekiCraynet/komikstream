import { describe, expect, it } from "vitest";
import { seoMeta, truncateDescription, websiteJsonLd } from "./seo";

describe("seoMeta", () => {
  it("ships description, OG, canonical and hreflang", () => {
    const meta = seoMeta({ title: "T", description: "D", path: "/manga/x", image: "https://img/c.jpg" });
    const flat = JSON.stringify(meta);
    expect(flat).toContain('"name":"description"');
    expect(flat).toContain("https://kuromanga.id/manga/x");
    expect(flat).toContain('"rel":"canonical"');
    expect(flat).toContain('"hrefLang":"id"');
    expect(flat).toContain("summary_large_image");
  });
  it("noindex pages get robots and no canonical", () => {
    const flat = JSON.stringify(seoMeta({ title: "T", noindex: true }));
    expect(flat).toContain("noindex, nofollow");
    expect(flat).not.toContain("canonical");
  });
  it("truncates descriptions at word boundaries", () => {
    const out = truncateDescription("kata ".repeat(60));
    expect(out.length).toBeLessThanOrEqual(155);
    expect(out.endsWith("…")).toBe(true);
  });
  it("website JSON-LD has SearchAction", () => {
    expect(JSON.stringify(websiteJsonLd())).toContain("SearchAction");
  });
});
