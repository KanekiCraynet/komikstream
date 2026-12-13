// Public shell cache: guest HTML is identical for everyone (auth state is
// hydrated client-side by Clerk), so shared caches may store it. Any Clerk
// session cookie => private, never shared. Chapter reader excluded from
// shared cache when authed (history/tier in loader); guest reader cached.
//
// Vercel consumes s-maxage/stale-while-revalidate from Cache-Control for
// its own edge and strips them before the response reaches Cloudflare
// (verified live 13 Dec 2026: only "public, max-age=0" arrived,
// cf-cache-status DYNAMIC). CDN-Cache-Control is the standard shared-cache
// header; Cloudflare-CDN-Cache-Control is Cloudflare-specific and passes
// through Vercel untouched, so the shared TTL survives both layers.
// Cloudflare still needs a cache rule (cache eligible for guest HTML,
// bypass when a __session cookie is present) before it stores HTML.
export function cdnCacheHeaders(shared: string): Record<string, string> {
  return {
    "CDN-Cache-Control": shared,
    "Cloudflare-CDN-Cache-Control": shared,
  };
}

export function publicCacheHeaders(request: Request): Record<string, string> {
  const cookie = request.headers.get("cookie") ?? "";
  const authed = /(?:^|;\s*)(__session|__client_uat)=/.test(cookie);
  return authed
    ? { "Cache-Control": "private, no-store", ...cdnCacheHeaders("no-store") }
    : {
        "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=86400",
        ...cdnCacheHeaders("public, s-maxage=300, stale-while-revalidate=86400"),
        Vary: "Cookie",
      };
}
