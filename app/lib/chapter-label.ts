const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CUID = /^c[a-z0-9]{20,}$/i;

/** Human chapter label, never a raw UUID/cuid. Parses "…-chapter-261",
 *  "chapter-12.5", "Chapter 7" titles; fallback when no number exists. */
export function chapterLabel(raw?: string | null, fallback = "Chapter terbaru"): string {
  if (!raw) return fallback;
  const s = raw.trim();
  if (UUID.test(s) || CUID.test(s)) return fallback;
  const m = s.match(/chapter[-_\s]*(\d+(?:\.\d+)?)/i) ?? s.match(/^ch\.?\s*(\d+(?:\.\d+)?)$/i);
  if (m) return `Chapter ${m[1]}`;
  // Bare slug with trailing number, e.g. "one-piece-1098" — only when the
  // tail is not part of a UUID fragment.
  const tail = s.match(/-(\d+(?:\.\d+)?)$/);
  if (tail && !/[0-9a-f]{8}-/i.test(s)) return `Chapter ${tail[1]}`;
  return fallback;
}

export function chapterLabelShort(raw?: string | null, fallback = "Chapter terbaru"): string {
  const label = chapterLabel(raw, fallback);
  return label.replace(/^Chapter /, "Ch. ");
}

/** Proxy URL for hotlink-blocked image hosts (reader/cover onError fallback). */
export function imgProxy(url: string): string {
  return `/api/img?url=${encodeURIComponent(url)}`;
}

/** Rotating chapter-media hosts 403 any foreign Referer and are flaky
 *  direct from browsers; serve those through /api/img first (verified:
 *  direct 200 no-referrer, 403 with kuromanga Referer, proxy 200).
 *  Mirrors the proxy allowlist in app/routes/api.img.ts. */
export function readerSrc(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    if ((host.endsWith(".lol") || host.endsWith(".asia")) && u.pathname.startsWith("/media/"))
      return imgProxy(url);
  } catch { /* fall through */ }
  return url;
}
