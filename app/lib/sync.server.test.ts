import { describe, expect, it } from "vitest";
import { mergeDetail, parseDetail, slugCandidates } from "./sync.server";

describe("parseDetail", () => {
  it("bacakomik shape", () => {
    const d = parseDetail("bacakomik", { success: true, detail: {
      rating: "7.7", synopsis: "s", status: "Berjalan",
      genres: [{ title: "Action", slug: "action" }],
      chapters: [{ title: "", slug: "x-chapter-2", date: "1 hari" }, { slug: "x-chapter-1" }, { title: "bad" }],
    }});
    expect(d?.rating).toBe("7.7");
    expect(d?.chapters.map((c) => c.slug)).toEqual(["x-chapter-2", "x-chapter-1"]);
  });
  it("komikindo shape", () => {
    const d = parseDetail("komikindo", { success: true, data: {
      image: "https://i/x.jpg", rating: "7",
      detail: { status: "Berjalan", illustrator: "A" },
      genres: [{ name: "Action", slug: "/genres/action" }],
      chapters: [{ slug: "x-chapter-1" }],
    }});
    expect(d?.cover).toBe("https://i/x.jpg");
    expect(d?.artist).toBe("A");
    expect(d?.genres?.[0].slug).toBe("action");
  });
  it("rejects failure bodies", () => {
    expect(parseDetail("bacakomik", { success: false })).toBeNull();
    expect(parseDetail("komikindo", null)).toBeNull();
  });
});

describe("mergeDetail", () => {
  it("never blanks known fields", () => {
    const head = mergeDetail({ synopsis: "old", rating: "8" }, { chapters: [], rating: "9" });
    expect(head.synopsis).toBe("old");
    expect(head.rating).toBe("9");
  });
});

describe("slugCandidates", () => {
  it("dedupes and strips media suffix", () => {
    expect(slugCandidates("wind-breaker-manhwa", "Wind Breaker")).toEqual(["wind-breaker-manhwa", "wind-breaker"]);
  });
  it("puts verified source alias first", () => {
    expect(slugCandidates("demonic-emperor", "Demonic Emperor")[0]).toBe("magic-emperor");
    expect(slugCandidates("return-of-the-mount-hua-sect", "Return Of The Mount Hua Sect")[0])
      .toBe("return-of-the-flowery-mountain-sect");
  });
});
