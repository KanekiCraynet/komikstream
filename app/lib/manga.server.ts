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
    let name: string; let host = ""; let path = "";
    try { const parsed = new URL(u); host = parsed.hostname; path = parsed.pathname; name = path.split("/").pop() ?? u; } catch { return false; }
    if (pool.length > 1) {
      // Promo pages injected by sources: gambling/ad banners, incl.
      // non-gif ones under /media/ and blogger-hosted banners.
      if (/\.gif$/i.test(name)) return false;
      if (host.endsWith("blogger.googleusercontent.com")) return false;
      if (/(^|[-_/])(promo|banner|iklan|ads?|gambling|judi|slot|casino|deposit|bonus)([-_/.]|$)/i.test(path)) return false;
    }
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
        signal: AbortSignal.timeout(12000), // Sanka chapter payloads routinely take >4s (wind-breaker-556 verified)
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

/** Source chapter-slug candidates: DB slug may carry our manga slug while
 *  the source uses an alias / numeric prefix (sync aliases), or vice versa. */
const CHAPTER_PREFIX_ALIASES: Record<string, string[]> = {
  "academy-s-genius-swordmaster": ["643859-academys-genius-swordmaster"],
  "return-of-the-mount-hua-sect": ["return-of-the-flowery-mountain-sect"],
  "the-return-of-the-disaster-class-hero": ["733577-a-disaster-class-hero-has-returned"],
  "demonic-emperor": ["magic-emperor"],
  "swordmaster-s-youngest-son": ["swordmasters-youngest-son"],
  "trash-of-the-count-s-family": ["trash-of-the-counts-family"],
  "reincarnation-of-suicidal-battle-god": ["reincarnation-of-the-suicidal-battle-god"],
  "villain-to-kill": ["726080-villain-to-kill"],
  "return-of-frozen-player": ["722566-return-of-the-frozen-player", "return-of-the-frozen-player"],
  "the-great-mage-return-after-4000-years": ["315091-the-great-mage-returns-after-4000-years", "the-great-mage-returns-after-4000-years"],
  "ranker-s-return-remake": ["rankers-return-remake"],
  "the-return-of-the-crazy-demon": ["return-of-the-mad-demon"],
};
export function chapterSlugCandidates(chapterId: string, mangaSlug?: string): string[] {
  const m = chapterId.match(/^(.*?)(-chapter-.*)$/i);
  if (!m) return [chapterId];
  const [, prefix, suffix] = m;
  const prefixes = [prefix, mangaSlug, ...(mangaSlug ? CHAPTER_PREFIX_ALIASES[mangaSlug] ?? [] : []),
    ...(CHAPTER_PREFIX_ALIASES[prefix] ?? []), prefix.replace(/^\d+-/, "")];
  return [...new Set(prefixes.filter(Boolean).map((p) => `${p}${suffix}`))];
}

/** Signed Sanka media URLs expire; cached chapter images older than this
 *  are refetched opportunistically on view (stale copy kept on failure). */
export const IMAGES_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export function imagesStale(fetchedAt: Date | string | null | undefined, now = Date.now()): boolean {
  if (!fetchedAt) return true;
  const t = fetchedAt instanceof Date ? fetchedAt.getTime() : Date.parse(fetchedAt);
  return !Number.isFinite(t) || now - t > IMAGES_TTL_MS;
}

/** Try every slug candidate on both sources, then one retry pass.
 *  Empty-images success never blocks the next candidate/source. */
export async function fetchChapterAnywhere(chapterId: string, mangaSlug?: string) {
  const candidates = chapterSlugCandidates(chapterId, mangaSlug);
  for (let pass = 0; pass < 2; pass++) {
    for (const cand of candidates) {
      for (const source of ["bacakomik", "komikindo"] as const) {
        const remote = await fetchSankaChapter(cand, source);
        if (remote?.images.length) return remote;
      }
    }
  }
  return null;
}
