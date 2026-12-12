export function parseImages(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const urls = raw
    .map((item: unknown): string | null => {
      if (typeof item === "string") return item;
      if (
        item &&
        typeof item === "object" &&
        "url" in item &&
        typeof item.url === "string"
      ) {
        return item.url;
      }
      return null;
    })
    .filter((url): url is string => url !== null && url.startsWith("https://"));
  // Ad/banner filtering (verified live 12 Dec): komikindo prepends a
  // blogger.googleusercontent.com gambling .gif before the real pages,
  // which live under /media/ on rotating .lol/.asia hosts. When most
  // images are /media/ pages, anything outside /media/ is an ad.
  // Also drop standalone .gif banners and dedupe by filename (same page
  // served from several rotating hosts).
  const media = urls.filter((u) => { try { return new URL(u).pathname.startsWith("/media/"); } catch { return false; } });
  const pool = media.length >= Math.max(2, urls.length - 2) ? media : urls;
  const seen = new Set<string>();
  return pool.filter((u) => {
    let name: string;
    try { name = new URL(u).pathname.split("/").pop() ?? u; } catch { return false; }
    if (/\.gif$/i.test(name) && pool.length > 1) return false;
    if (seen.has(name)) return false;
    seen.add(name);
    return true;
  }).slice(0, 300);
}

type SourceName = "bacakomik" | "komikindo";

const SANKA_BASE = (process.env.SANKA_BASE_URL ?? "https://www.sankavollerei.web.id").replace(/\/$/, "");

const SOURCE_URL: Record<SourceName, string> = {
  bacakomik: `${SANKA_BASE}/comic/bacakomik`,
  komikindo: `${SANKA_BASE}/comic/komikindo`,
};

// Circuit breaker per source: Sanka 403s datacenter IPs, so without this
// every uncached chapter view pays 2 sequential timeouts and hammers it.
const sankaState = new Map<SourceName, { fails: number; openUntil: number }>();
const sankaInflight = new Map<string, Promise<unknown>>();
function sankaOpen(source: SourceName) {
  const s = sankaState.get(source);
  return !!s && Date.now() < s.openUntil;
}
function sankaRecord(source: SourceName, ok: boolean) {
  const s = sankaState.get(source) ?? { fails: 0, openUntil: 0 };
  s.fails = ok ? 0 : s.fails + 1;
  if (s.fails >= 3) { s.openUntil = Date.now() + 60_000; s.fails = 0; }
  sankaState.set(source, s);
}

export async function fetchSankaChapter(
  chapterId: string,
  source: SourceName = "bacakomik",
) {
  if (sankaOpen(source)) return null;
  const key = `${source}:${chapterId}`;
  const pending = sankaInflight.get(key);
  if (pending) return pending as ReturnType<typeof fetchSankaChapterInner>;
  const run = fetchSankaChapterInner(chapterId, source).finally(() => sankaInflight.delete(key));
  sankaInflight.set(key, run);
  return run;
}

async function fetchSankaChapterInner(
  chapterId: string,
  source: SourceName,
) {
  let response: Response;
  try {
    response = await fetch(
      `${SOURCE_URL[source]}/chapter/${encodeURIComponent(chapterId)}`,
      {
        headers: { "user-agent": "KomikStream development reader" },
        signal: AbortSignal.timeout(4000),
      },
    );
  } catch {
    sankaRecord(source, false);
    return null;
  }
  if (!response.ok) { sankaRecord(source, false); return null; }
  let body: {
    success?: boolean;
    title?: string;
    images?: unknown;
    navigation?: { next?: string | null; prev?: string | null };
    data?: {
      title?: string;
      images?: unknown;
      navigation?: { next?: string | null; prev?: string | null };
    };
  };
  try {
    body = (await response.json()) as typeof body;
  } catch {
    sankaRecord(source, false);
    return null;
  }
  if (!body.success) { sankaRecord(source, false); return null; }
  const data = source === "komikindo" ? body.data : body;
  if (!data) { sankaRecord(source, false); return null; }
  sankaRecord(source, true);
  return {
    title: data.title ?? chapterId,
    images: parseImages(data.images),
    next: data.navigation?.next ?? null,
    prev: data.navigation?.prev ?? null,
  };
}
