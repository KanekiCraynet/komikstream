import type { Route } from "./+types/api.img";
import { cdnCacheHeaders } from "~/lib/cache-headers";
import { cappedStream, MAX_IMAGE_BYTES } from "~/lib/img-proxy";
import { createRateLimiter, getClientIp, rateLimitExceededResponse } from "~/lib/rate-limit.server";
import { methodNotAllowed } from "~/lib/method-not-allowed";

// Generous per-IP cap: a chapter is tens of images, but the proxy must
// not be a free bandwidth relay for allowlisted hosts.
const imgRateLimiter = createRateLimiter({ limit: 600, windowMs: 60_000 });

/** Image proxy fallback for hotlink-blocked hosts. Source hosts 403 when a
 *  Referer is sent; server fetch sends none. SSRF-safe: https only, host
 *  allowlist (known cover/chapter image hosts; rotating .lol/.asia media
 *  hosts only under /media/), image content-type required. */
const ALLOWED_SUFFIXES = [
  ".googleusercontent.com",
  ".komiku.org",
  ".sankavollerei.web.id",
  ".wp.com",
];
const MEDIA_SUFFIXES = [".lol", ".asia"];

function allowed(url: URL): boolean {
  if (url.protocol !== "https:" || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(":")) return false;
  if (ALLOWED_SUFFIXES.some((s) => host.endsWith(s))) return true;
  return MEDIA_SUFFIXES.some((s) => host.endsWith(s)) && url.pathname.startsWith("/media/");
}

export async function loader({ request }: Route.LoaderArgs) {
  const limit = imgRateLimiter.check(getClientIp(request));
  if (!limit.allowed) return rateLimitExceededResponse(limit);
  const raw = new URL(request.url).searchParams.get("url");
  if (!raw) return new Response("Missing url", { status: 400 });
  let url: URL;
  try { url = new URL(raw); } catch { return new Response("Bad url", { status: 400 }); }
  if (!allowed(url)) return new Response("Host not allowed", { status: 403 });
  // Manual redirects: re-validate every hop so an allowlisted host cannot
  // bounce the proxy to an internal/metadata address (SSRF via redirect).
  let upstream: Response | null = null;
  let current = url;
  const transfer = new AbortController();
  const transferTimer = setTimeout(() => transfer.abort(), 30_000);
  try {
    for (let hop = 0; hop < 4; hop++) {
      const res = await fetch(current, {
        headers: { "user-agent": "Mozilla/5.0 (compatible; KuroManga/1.0)" },
        signal: transfer.signal,
        redirect: "manual",
      });
      if (res.status >= 300 && res.status < 400) {
        await res.body?.cancel().catch(() => {});
        const loc = res.headers.get("location");
        if (!loc) { clearTimeout(transferTimer); return new Response("Bad redirect", { status: 502 }); }
        current = new URL(loc, current);
        if (!allowed(current)) { clearTimeout(transferTimer); return new Response("Host not allowed", { status: 403 }); }
        continue;
      }
      upstream = res;
      break;
    }
  } catch { clearTimeout(transferTimer); return new Response("Upstream unreachable", { status: 502 }); }
  if (!upstream) { clearTimeout(transferTimer); return new Response("Too many redirects", { status: 502 }); }
  const type = (upstream.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  // SVG excluded: script-bearing image served same-origin is stored XSS.
  const SAFE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];
  const len = Number(upstream.headers.get("content-length") ?? 0);
  if (!upstream.ok || !SAFE_TYPES.includes(type) || !upstream.body || len > MAX_IMAGE_BYTES) {
    clearTimeout(transferTimer);
    await upstream.body?.cancel().catch(() => {});
    return new Response("Not an image", { status: 502 });
  }
  // content-length is only a hint (chunked responses omit it): count
  // bytes while streaming and abort past the cap.
  const body = cappedStream(upstream.body, MAX_IMAGE_BYTES, () => clearTimeout(transferTimer));
  return new Response(body, {
    headers: {
      "Content-Type": type,
      "Cache-Control": "public, max-age=604800, s-maxage=2592000, stale-while-revalidate=604800, stale-if-error=604800, immutable",
      ...cdnCacheHeaders("public, s-maxage=2592000, stale-while-revalidate=604800, stale-if-error=604800, immutable"),
      ...(len > 0 ? { "Content-Length": String(len) } : {}),
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

// Wrong method (POST/PUT/…): 405 + Allow instead of React Router's default.
export async function action() {
  return methodNotAllowed("GET, HEAD");
}
