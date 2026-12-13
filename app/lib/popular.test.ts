import { describe, expect, it } from "vitest";
import { fillPopular, rankKomikIds, windowStart } from "./popular";

describe("windowStart", () => {
  it("returns exactly N days before now", () => {
    const now = new Date("2026-12-04T07:00:00.000Z");
    expect(windowStart(now, 7).toISOString()).toBe("2026-11-27T07:00:00.000Z");
    expect(windowStart(now, 30).toISOString()).toBe(
      "2026-11-04T07:00:00.000Z",
    );
  });
});

describe("rankKomikIds", () => {
  const resolve = (map: Record<string, string>) => (id: string) => map[id];

  it("sums counts per komik across several chapters", () => {
    const ranked = rankKomikIds(
      [
        { contentId: "ch-a1", count: 5 },
        { contentId: "ch-a2", count: 3 },
        { contentId: "ch-b1", count: 6 },
      ],
      resolve({ "ch-a1": "komik-a", "ch-a2": "komik-a", "ch-b1": "komik-b" }),
    );
    expect(ranked).toEqual([
      { komikId: "komik-a", count: 8 },
      { komikId: "komik-b", count: 6 },
    ]);
  });

  it("drops contentIds that resolve to no komik instead of faking a rank", () => {
    const ranked = rankKomikIds(
      [
        { contentId: "ch-ghost", count: 99 },
        { contentId: "ch-a1", count: 2 },
      ],
      resolve({ "ch-a1": "komik-a" }),
    );
    expect(ranked).toEqual([{ komikId: "komik-a", count: 2 }]);
  });

  it("sorts by count desc with a deterministic tie-break", () => {
    const ranked = rankKomikIds(
      [
        { contentId: "ch-b", count: 4 },
        { contentId: "ch-a", count: 4 },
        { contentId: "ch-c", count: 9 },
      ],
      resolve({ "ch-a": "komik-a", "ch-b": "komik-b", "ch-c": "komik-c" }),
    );
    expect(ranked.map((r) => r.komikId)).toEqual([
      "komik-c",
      "komik-a",
      "komik-b",
    ]);
  });

  it("respects the limit and ignores non-positive counts", () => {
    const ranked = rankKomikIds(
      [
        { contentId: "ch-a", count: 3 },
        { contentId: "ch-b", count: 0 },
        { contentId: "ch-c", count: -1 },
        { contentId: "ch-d", count: 5 },
      ],
      resolve({
        "ch-a": "komik-a",
        "ch-b": "komik-b",
        "ch-c": "komik-c",
        "ch-d": "komik-d",
      }),
      1,
    );
    expect(ranked).toEqual([{ komikId: "komik-d", count: 5 }]);
  });

  it("returns an empty list when nothing resolves", () => {
    expect(rankKomikIds([], () => undefined)).toEqual([]);
    expect(
      rankKomikIds([{ contentId: "ch-x", count: 1 }], () => undefined),
    ).toEqual([]);
  });
});

describe("fillPopular", () => {
  const candidates = [
    { id: "a", rating: 9.5, views: 10, chaptersCount: 20, latestAt: 300 },
    { id: "b", rating: 8, views: 999, chaptersCount: 30, latestAt: 100 },
    { id: "c", rating: 7, views: 50, chaptersCount: 500, latestAt: 200 },
  ];
  it("uses distinct metrics per tab and keeps real rows first", () => {
    expect(fillPopular([], candidates, "latestAt").map((x) => x.id)).toEqual(["a", "c", "b"]);
    expect(fillPopular([], candidates, "views").map((x) => x.id)).toEqual(["b", "c", "a"]);
    expect(fillPopular([candidates[2]], candidates, "chaptersCount").map((x) => x.id)).toEqual(["c", "b", "a"]);
  });
});
