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
//
// Emergency 13 Dec 2026: Vercel Fast Origin Transfer hit 104% of the
// Hobby allowance. Guest HTML was s-maxage=60 with Vary: Cookie, which
// fragments/bypasses the Vercel edge cache (x-vercel-cache MISS on every
// probe) and re-renders ~281 KB of home HTML at origin each minute.
// Guest TTL is now 1h fresh + 24h stale-while-revalidate (catalog sync
// runs every 30 min; stale HTML is acceptable, origin bytes are not),
// and Vary: Cookie is gone: authed requests already get no-store below
// and the Cloudflare rule bypasses __session, so shared entries are
// guest-only by construction.
export function cdnCacheHeaders(shared: string): Record<string, string> {
  return {
    "CDN-Cache-Control": shared,
    "Cloudflare-CDN-Cache-Control": shared,
  };
}

export function publicCacheHeaders(
  request: Request,
  ttlSeconds = 3600,
  staleSeconds = 86400,
): Record<string, string> {
  const cookie = request.headers.get("cookie") ?? "";
  const authed = /(?:^|;\s*)(__session|__client_uat)=/.test(cookie);
  return authed
    ? { "Cache-Control": "private, no-store", ...cdnCacheHeaders("no-store") }
    : {
        "Cache-Control": `public, max-age=0, s-maxage=${ttlSeconds}, stale-while-revalidate=${staleSeconds}, stale-if-error=${staleSeconds}`,
        ...cdnCacheHeaders(
          `public, s-maxage=${ttlSeconds}, stale-while-revalidate=${staleSeconds}, stale-if-error=${staleSeconds}`,
        ),
      };
}
