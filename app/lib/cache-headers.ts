// Public shell cache: guest HTML is identical for everyone (auth state is
// hydrated client-side by Clerk), so Cloudflare may cache it. Any Clerk
// session cookie => private, never shared. Chapter reader excluded from
// shared cache when authed (history/tier in loader); guest reader cached.
export function publicCacheHeaders(request: Request): Record<string, string> {
  const cookie = request.headers.get("cookie") ?? "";
  const authed = /(?:^|;\s*)(__session|__client_uat)=/.test(cookie);
  return authed
    ? { "Cache-Control": "private, no-store" }
    : {
        "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=86400",
        Vary: "Cookie",
      };
}
