import { afterEach, describe, expect, it, vi } from "vitest";
import { mergeDetail, parseDetail, slugCandidates, syncCatalog, type SyncDb } from "./sync.server";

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
      image: "https://i/x.jpg", rating: "7", description: "sinopsis komikindo",
      detail: { status: "Berjalan", illustrator: "A" },
      genres: [{ name: "Action", slug: "/genres/action" }],
      chapters: [{ slug: "x-chapter-1" }],
    }});
    expect(d?.synopsis).toBe("Sinopsis komikindo");
    expect(d?.cover).toBe("https://i/x.jpg");
    expect(d?.artist).toBe("A");
    expect(d?.genres?.[0].slug).toBe("action");
  });
  it("drops UUID placeholder chapter slugs from source detail", () => {
    const d = parseDetail("bacakomik", { success: true, detail: {
      chapters: [{ slug: "a6811f46-ed2a-4879-ac91-825a988d54d2" }, { slug: "x-chapter-1" }],
    }});
    expect(d?.chapters.map((c) => c.slug)).toEqual(["x-chapter-1"]);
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
    expect(slugCandidates("return-of-frozen-player")[0]).toBe("722566-return-of-the-frozen-player");
    expect(slugCandidates("the-great-mage-return-after-4000-years")[0])
      .toBe("315091-the-great-mage-returns-after-4000-years");
    expect(slugCandidates("ranker-s-return-remake")[0]).toBe("rankers-return-remake");
    expect(slugCandidates("the-return-of-the-crazy-demon")[0]).toBe("return-of-the-mad-demon");
  });
});

describe("syncCatalog UUID cleanup", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("canonical insert replaces imageless UUID rows, keeps image-bearing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, detail: {
        chapters: [{ slug: "x-chapter-2" }, { slug: "x-chapter-1" }],
      }}),
    })));
    const uuid = "a6811f46-ed2a-4879-ac91-825a988d54d2";
    const uuidImg = "b6811f46-ed2a-4879-ac91-825a988d54d2";
    const deleted: unknown[] = [];
    const db: SyncDb = {
      komik: {
        findMany: async () => [{ id: "k1", slug: "x", title: "X", genres: null, chapters: null }],
        update: async () => ({}),
      },
      komikChapter: {
        upsert: async () => ({}),
        createMany: async () => ({}),
        findMany: async (args: any) => args.where.id
          ? [{ id: "u1", chapterId: uuid, images: null },
             { id: "u2", chapterId: uuidImg, images: ["https://i/1.jpg"] }]
          : [{ id: "u1", chapterId: uuid }, { id: "u2", chapterId: uuidImg },
             { id: "c1", chapterId: "x-chapter-2" }],
        deleteMany: async (args: unknown) => { deleted.push(args); return {}; },
      },
    };
    const result = await syncCatalog(db, { limit: 1, delayMs: 0 });
    expect(result.synced).toBe(1);
    expect(result.uuidRemoved).toBe(1);
    expect(result.uuidKept).toBe(1);
    expect(deleted).toEqual([{ where: { id: { in: ["u1"] } } }]);
  });
});
