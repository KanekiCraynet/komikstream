import { describe, expect, it } from "vitest";
import { cdnCacheHeaders, publicCacheHeaders } from "./cache-headers";

describe("publicCacheHeaders", () => {
  it("guest: shared TTL in CDN headers that survive Vercel stripping", () => {
    const h = publicCacheHeaders(new Request("https://kuromanga.id/"));
    expect(h["Cache-Control"]).toContain("s-maxage=3600");
    expect(h["CDN-Cache-Control"]).toBe("public, s-maxage=3600, stale-while-revalidate=86400, stale-if-error=86400");
    expect(h["Cloudflare-CDN-Cache-Control"]).toBe(h["CDN-Cache-Control"]);
    expect(h.Vary).toBeUndefined();
  });

  it("authed: no-store everywhere, including shared caches", () => {
    const req = new Request("https://kuromanga.id/", {
      headers: { cookie: "foo=1; __session=abc" },
    });
    const h = publicCacheHeaders(req);
    expect(h["Cache-Control"]).toBe("private, no-store");
    expect(h["CDN-Cache-Control"]).toBe("no-store");
    expect(h["Cloudflare-CDN-Cache-Control"]).toBe("no-store");
  });

  it("cdnCacheHeaders mirrors the value to both CDN headers", () => {
    expect(cdnCacheHeaders("public, s-maxage=60")).toEqual({
      "CDN-Cache-Control": "public, s-maxage=60",
      "Cloudflare-CDN-Cache-Control": "public, s-maxage=60",
    });
  });
});
