import { describe, expect, it } from "vitest";
import { chapterLabel, chapterLabelShort } from "./chapter-label";

describe("chapterLabel", () => {
  it("parses slug chapter number", () => {
    expect(chapterLabel("disastrous-necromancer-chapter-261")).toBe("Chapter 261");
    expect(chapterLabelShort("x-chapter-12.5")).toBe("Ch. 12.5");
    expect(chapterLabel("Chapter 7")).toBe("Chapter 7");
  });
  it("never shows UUID/cuid", () => {
    expect(chapterLabel("0ee5001f-242f-439a-838b-1505a1a49cb7")).toBe("Chapter terbaru");
    expect(chapterLabel("clxyz1234567890abcdefghij")).toBe("Chapter terbaru");
    expect(chapterLabel(undefined)).toBe("Chapter terbaru");
    expect(chapterLabel("some-slug")).toBe("Chapter terbaru");
  });
});
