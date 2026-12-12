import type { Route } from "./+types/api.img";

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
  const raw = new URL(request.url).searchParams.get("url");
  if (!raw) return new Response("Missing url", { status: 400 });
  let url: URL;
  try { url = new URL(raw); } catch { return new Response("Bad url", { status: 400 }); }
  if (!allowed(url)) return new Response("Host not allowed", { status: 403 });
  let upstream: Response;
  try {
    upstream = await fetch(url, {
      headers: { "user-agent": "Mozilla/5.0 (compatible; KuroManga/1.0)" },
      signal: AbortSignal.timeout(10000),
      redirect: "follow",
    });
  } catch { return new Response("Upstream unreachable", { status: 502 }); }
  const type = upstream.headers.get("content-type") ?? "";
  if (!upstream.ok || !type.startsWith("image/") || !upstream.body)
    return new Response("Not an image", { status: 502 });
  return new Response(upstream.body, {
    headers: {
      "Content-Type": type,
      "Cache-Control": "public, max-age=86400, s-maxage=604800, immutable",
    },
  });
}
