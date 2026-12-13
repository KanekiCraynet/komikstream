import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchSankaChapter, imagesStale, IMAGES_TTL_MS, parseImages } from "./manga.server";

describe("imagesStale", () => {
  const now = Date.parse("2026-12-13T00:00:00Z");
  it("fresh within TTL, stale past it, missing/invalid stale", () => {
    expect(imagesStale(new Date(now - IMAGES_TTL_MS + 1000), now)).toBe(false);
    expect(imagesStale(new Date(now - IMAGES_TTL_MS - 1000), now)).toBe(true);
    expect(imagesStale(null, now)).toBe(true);
    expect(imagesStale("not-a-date", now)).toBe(true);
  });
});

describe("parseImages", () => {
  it("keeps only non-empty image URLs", () => {
    expect(parseImages(["https://cdn/a.webp", "", 4, null])).toEqual([
      "https://cdn/a.webp",
    ]);
  });

  it("drops komikindo ad gif and dedupes rotating-host pages", () => {
    expect(
      parseImages([
        { id: 1, url: "https://blogger.googleusercontent.com/img/b/x/s1600/ad.gif" },
        { id: 2, url: "https://a.lol/media/1/ch/page1.jpeg?mi_delivery=1" },
        { id: 3, url: "https://ss.b.asia/media/1/ch/page2.jpeg?mi_delivery=1" },
        { id: 4, url: "https://c.lol/media/1/ch/page1.jpeg?mi_delivery=1" },
      ]),
    ).toEqual([
      "https://a.lol/media/1/ch/page1.jpeg?mi_delivery=1",
      "https://ss.b.asia/media/1/ch/page2.jpeg?mi_delivery=1",
    ]);
  });

  it("drops promo pages even when non-gif under /media/", () => {
    expect(parseImages([
      "https://a.lol/media/1/ch/promo-slot.jpg",
      "https://a.lol/media/1/ch/page1.jpeg",
      "https://blogger.googleusercontent.com/img/b/x/s1600/banner.jpg",
      "https://a.lol/media/1/ch/page2.jpeg",
      "https://a.lol/media/1/ch/iklan-deposit.webp",
    ])).toEqual([
      "https://a.lol/media/1/ch/page1.jpeg",
      "https://a.lol/media/1/ch/page2.jpeg",
    ]);
  });

  it("supports {id,url}[] for komikindo images", () => {
    expect(
      parseImages([
        { id: 1, url: "https://cdn/a.jpg" },
        { id: 2, url: "https://cdn/b.jpg" },
        { id: 3, url: "" },
        {},
      ]),
    ).toEqual(["https://cdn/a.jpg", "https://cdn/b.jpg"]);
  });
});

describe("fetchSankaChapter with komikindo shape", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("extracts images from body.data shape", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            title: "Chapter 20",
            images: [
              { id: 1, url: "https://cdn/a.jpg" },
              { id: 2, url: "https://cdn/b.jpg" },
            ],
            navigation: { prev: "ch-19", next: null },
          },
        }),
        { headers: { "content-type": "application/json" } },
      ),
    );
    const result = await fetchSankaChapter("test-chapter", "komikindo");
    expect(result).toEqual({
      title: "Chapter 20",
      images: ["https://cdn/a.jpg", "https://cdn/b.jpg"],
      next: null,
      prev: "ch-19",
    });
  });

  it("falls back to flat body shape for bacakomik", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          title: "Bacakomik Chapter",
          images: ["https://cdn/legacy.jpg"],
          navigation: { prev: null, next: null },
        }),
        { headers: { "content-type": "application/json" } },
      ),
    );
    const result = await fetchSankaChapter("test-chapter", "bacakomik");
    expect(result?.images).toEqual(["https://cdn/legacy.jpg"]);
    expect(result?.title).toBe("Bacakomik Chapter");
  });

  it("passes an abort signal to fetch", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, title: "T", images: [] }), {
        headers: { "content-type": "application/json" },
      }),
    );
    await fetchSankaChapter("test-chapter", "bacakomik");
    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("returns null when fetch rejects (timeout/abort)", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(
      new DOMException("The operation timed out", "TimeoutError"),
    );
    const result = await fetchSankaChapter("test-chapter", "bacakomik");
    expect(result).toBeNull();
  });

  it("returns null when the body is not valid JSON", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("not json at all", {
        headers: { "content-type": "text/html" },
      }),
    );
    const result = await fetchSankaChapter("test-chapter", "bacakomik");
    expect(result).toBeNull();
  });
});
