import type { Route } from "./+types/robots.txt";
import { cdnCacheHeaders } from "~/lib/cache-headers";
import { SITE_ORIGIN } from "~/lib/seo";

/**
 * Plain-text robots.txt. Declared as an explicit static route in routes.ts:
 * React Router ranks static segments above the dynamic `:chapterId` route,
 * so /robots.txt is never swallowed by the chapter catch-all (the same
 * holds for /sitemap.xml). Sitemap URL uses the canonical origin so the
 * www duplicate never advertises itself.
 */
export async function loader(_args: Route.LoaderArgs) {
  const body = [
    "User-agent: *",
    "Allow: /",
    "Disallow: /api/",
    "Disallow: /account",
    "Disallow: /bookmark",
    "Disallow: /history",
    "Disallow: /search",
    "Disallow: /sign-in",
    "Disallow: /sign-up",
    "",
    `Sitemap: ${SITE_ORIGIN}/sitemap.xml`,
    "",
  ].join("\n");
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      // 1h, not 24h: a stale edge copy once hid robots changes for a day.
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
      ...cdnCacheHeaders("public, s-maxage=3600"),
    },
  });
}
