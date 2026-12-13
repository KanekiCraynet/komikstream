// Catalog sync: fill Komik metadata + KomikChapter rows from Sanka.
// bacakomik first, komikindo fallback (same order as the reader).
// Batch-limited and resumable: each run takes the least-recently-updated
// titles, so repeated runs walk the whole catalog. Idempotent upserts;
// chapter images stay lazy (reader fetches + caches on first view).
import { parseImages } from "./manga.server.ts";
import { cleanPersonName, cleanSynopsis, mergeMetadata, type MangaMetadata, type SankaChapter } from "./manga-types.ts";
import { isCanonicalChapterId, isUuidChapterId } from "./chapter-label.ts";

export type SyncDb = {
  komik: {
    findMany(args: unknown): Promise<{ id: string; slug: string; title: string; genres: unknown; chapters: unknown }[]>;
    update(args: unknown): Promise<unknown>;
  };
  komikChapter: {
    upsert(args: unknown): Promise<unknown>;
    createMany?(args: unknown): Promise<unknown>;
    findMany?(args: unknown): Promise<{ id: string; chapterId: string; images?: unknown }[]>;
    deleteMany?(args: unknown): Promise<unknown>;
  };
};

type SourceName = "bacakomik" | "komikindo";
const SANKA_BASE = (process.env.SANKA_BASE_URL ?? "https://www.sankavollerei.web.id").replace(/\/$/, "");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type SyncDetail = MangaMetadata & { cover?: string; chapters: SankaChapter[] };

const str = (v: unknown) => (typeof v === "string" && v.trim() && v.trim() !== "-" ? v.trim() : undefined);

/** Normalize both Sanka detail shapes into MangaMetadata + chapter list. */
export function parseDetail(source: SourceName, body: unknown): SyncDetail | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, any>;
  if (b.success === false) return null;
  const chaptersOf = (raw: unknown): SankaChapter[] =>
    Array.isArray(raw)
      ? raw.filter((c: any) => c && isCanonicalChapterId(c.slug))
          .map((c: any) => ({ title: str(c.title) ?? "", slug: c.slug, date: str(c.date) ?? str(c.releaseTime) }))
      : [];
  if (source === "bacakomik") {
    const d = b.detail;
    if (!d || typeof d !== "object") return null;
    return {
      cover: str(d.cover), rating: str(d.rating), otherTitle: str(d.otherTitle),
      status: str(d.status), type: str(d.type), author: cleanPersonName(d.author), artist: cleanPersonName(d.artist) ?? cleanPersonName(d.illustrator),
      release: str(d.release), series: str(d.series), reader: str(d.reader),
      synopsis: cleanSynopsis(str(d.synopsis) ?? str(d.description) ?? str(d.summary)),
      genres: Array.isArray(d.genres) ? d.genres.filter((g: any) => g?.title || g?.name) : undefined,
      chapters: chaptersOf(d.chapters),
    };
  }
  const d = b.data;
  if (!d || typeof d !== "object") return null;
  const det = (d.detail ?? {}) as Record<string, any>;
  return {
    cover: str(d.image) ?? str(d.cover), rating: str(d.rating),
    otherTitle: str(det.alternativeTitle), status: str(det.status), type: str(det.type),
    author: cleanPersonName(det.author), artist: cleanPersonName(det.illustrator) ?? cleanPersonName(det.artist),
    release: str(det.release),
    // Live komikindo field is data.description; synopsis is null at both
    // levels (verified 2026-12-13), so komikindo-only titles never got one.
    synopsis: cleanSynopsis(str(d.description) ?? str(d.synopsis) ?? str(det.description) ?? str(det.synopsis)),
    genres: Array.isArray(d.genres)
      ? d.genres.filter((g: any) => g?.name).map((g: any) => ({ name: g.name, slug: String(g.slug ?? "").replace(/^\/?genres\//, "") }))
      : undefined,
    chapters: chaptersOf(d.chapters ?? d.chapterList),
  };
}

/** Known DB-slug -> source-slug aliases; extend as failures are mapped. */
export const SOURCE_SLUG_ALIASES: Record<string, string> = {
  // Verified live 2026-12-12 via Sanka search + detail (chapters > 0).
  "swordmaster-s-youngest-son": "swordmasters-youngest-son",
  "trash-of-the-count-s-family": "trash-of-the-counts-family",
  "reincarnation-of-suicidal-battle-god": "reincarnation-of-the-suicidal-battle-god",
  "villain-to-kill": "726080-villain-to-kill",
  // Verified live 2026-12-12 (detail alternativeTitle matches DB title):
  // these sat at 1 chapter on the catalog front page while sync failed.
  "academy-s-genius-swordmaster": "643859-academys-genius-swordmaster", // komikindo, ch. 166
  "return-of-the-mount-hua-sect": "return-of-the-flowery-mountain-sect", // bacakomik, ch. 191
  "the-return-of-the-disaster-class-hero": "733577-a-disaster-class-hero-has-returned", // komikindo, ch. 200
  "demonic-emperor": "magic-emperor", // komikindo, ch. 945
  // Verified live 2026-12-13 via Sanka search + detail (bacakomik, chapters > 0):
  "return-of-frozen-player": "722566-return-of-the-frozen-player", // ch. 237
  "the-great-mage-return-after-4000-years": "315091-the-great-mage-returns-after-4000-years", // ch. 283
  "ranker-s-return-remake": "rankers-return-remake", // ch. 273
  "the-return-of-the-crazy-demon": "return-of-the-mad-demon", // ch. 224, otherTitle matches
};

/** Candidate source slugs for a DB slug: alias, slug itself, suffix-stripped
 *  variants (-manga/-manhwa/-manhua/-webtoon/-komik), title slug. */
export function slugCandidates(slug: string, title?: string): string[] {
  const out = [SOURCE_SLUG_ALIASES[slug], slug,
    slug.replace(/-(manga|manhwa|manhua|webtoon|komik)$/, ""),
    title?.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
  ].filter((v): v is string => !!v);
  return [...new Set(out)];
}

/** Search fallback: exact normalized-title match -> source slug. Handles
 *  numeric-prefixed source slugs aliases can't predict. */
export async function searchSlug(title: string, source: SourceName): Promise<string | null> {
  try {
    const res = await fetch(`${SANKA_BASE}/comic/${source}/search/${encodeURIComponent(title)}`, {
      headers: { "user-agent": "KomikStream catalog sync" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const body = await res.json() as { komikList?: { title?: string; slug?: string }[] };
    const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const hit = body.komikList?.find((k) => k.slug && k.title && norm(k.title) === norm(title));
    return hit?.slug ?? null;
  } catch { return null; }
}

async function fetchDetail(slug: string, source: SourceName): Promise<SyncDetail | null> {
  try {
    const res = await fetch(`${SANKA_BASE}/comic/${source}/detail/${encodeURIComponent(slug)}`, {
      headers: { "user-agent": "KomikStream catalog sync" },
      // Cold bacakomik detail measured 14.3s live (2026-12-13); 10s made
      // large titles fail sync intermittently. Search stays 10s.
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return null;
    return parseDetail(source, await res.json());
  } catch {
    return null;
  }
}

/** Merge fresh detail over stored metadata; never blank out known fields. */
export function mergeDetail(existing: MangaMetadata, fresh: SyncDetail): Record<string, unknown> {
  const head: Record<string, unknown> = { ...existing };
  for (const [k, v] of Object.entries(fresh)) {
    if (v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0)) head[k] = v;
  }
  return head;
}

export async function syncCatalog(
  db: SyncDb,
  opts: { limit?: number; delayMs?: number; slug?: string; log?: (m: string) => void } = {},
) {
  const limit = Math.min(Math.max(opts.limit ?? 10, 1), 50);
  const delayMs = opts.delayMs ?? 1500; // polite: ~1 req / 1.5s to Sanka
  const log = opts.log ?? (() => {});
  const rows = await db.komik.findMany({
    where: opts.slug ? { slug: opts.slug } : undefined,
    orderBy: { updatedAt: "asc" }, // resumable: stalest first
    take: opts.slug ? 1 : limit,
    select: { id: true, slug: true, title: true, genres: true, chapters: true },
  });
  const result = { scanned: rows.length, synced: 0, chapters: 0, uuidRemoved: 0, uuidKept: 0, failed: [] as string[] };
  for (const row of rows) {
    let detail: SyncDetail | null = null;
    for (const cand of slugCandidates(row.slug, row.title)) {
      detail = await fetchDetail(cand, "bacakomik");
      if (!detail || detail.chapters.length === 0 || !detail.synopsis || !detail.author || !detail.artist) {
        await sleep(delayMs);
        const alt = await fetchDetail(cand, "komikindo");
        // Fill missing metadata (synopsis/author/artist) from the
        // fallback source; chapters stay from the primary when present.
        detail = alt ? { ...alt, ...Object.fromEntries(Object.entries(detail ?? {}).filter(([, v]) => v !== undefined && v !== "" && !(Array.isArray(v) && !v.length))), chapters: detail?.chapters.length ? detail.chapters : alt.chapters } : detail;
      }
      if (detail && detail.chapters.length > 0) break;
      await sleep(delayMs);
    }
    if (!detail || detail.chapters.length === 0) {
      // Both sources: exact-title hits exist only on komikindo for some
      // titles (numeric-prefixed slugs), bacakomik-only search missed them.
      for (const source of ["bacakomik", "komikindo"] as const) {
        const found = await searchSlug(row.title, source);
        if (found) detail = (await fetchDetail(found, source)) ?? detail;
        if (detail && detail.chapters.length > 0) break;
        await sleep(delayMs);
      }
    }
    if (!detail || detail.chapters.length === 0) {
      // A detail with zero chapters is a miss, not a sync: counting it as
      // synced hid titles absent from both sources.
      result.failed.push(row.slug);
      log(`fail ${row.slug}`);
      // Touch updatedAt so a permanently-missing slug doesn't block the queue.
      await db.komik.update({ where: { id: row.id }, data: { title: row.title } });
      await sleep(delayMs);
      continue;
    }
    const head = mergeDetail(mergeMetadata(row.chapters, row.genres), detail);
    await db.komik.update({
      where: { id: row.id },
      data: { chapters: [head], ...(detail.genres?.length ? { genres: [{ genres: detail.genres }] } : {}) },
    });
    // Chapter rows metadata-only; images cached lazily by the reader.
    // parseImages reused if a source ever embeds images in detail.
    // Batch insert (skipDuplicates): thousands of chapters/title made
    // sequential upserts the sync bottleneck and cron-timeout risk.
    const chapterRows = detail.chapters.map((ch) => {
      const images = parseImages((ch as any).images);
      return { komikId: row.id, chapterId: ch.slug,
        ...(images.length ? { images, imagesFetchedAt: new Date() } : {}) };
    });
    if (db.komikChapter.createMany) {
      for (let i = 0; i < chapterRows.length; i += 500)
        await db.komikChapter.createMany({ data: chapterRows.slice(i, i + 500), skipDuplicates: true });
    } else {
      for (const data of chapterRows)
        await db.komikChapter.upsert({ where: { chapterId: data.chapterId }, create: data, update: {} });
    }
    // Canonical rows now replace legacy UUID placeholder rows for this
    // title. Delete only imageless placeholders; an image-bearing UUID
    // row is kept (its chapter number is unknown, deleting could lose
    // cached pages) and reported via uuidKept for manual mapping. The
    // reader route 301s its URL to the latest canonical chapter anyway.
    if (db.komikChapter.findMany && db.komikChapter.deleteMany) {
      const existing = await db.komikChapter.findMany({
        where: { komikId: row.id }, select: { id: true, chapterId: true },
      });
      const uuidIds = existing.filter((r) => isUuidChapterId(r.chapterId)).map((r) => r.id);
      if (uuidIds.length) {
        const uuidRows = await db.komikChapter.findMany({
          where: { id: { in: uuidIds } }, select: { id: true, chapterId: true, images: true },
        });
        const removable = uuidRows.filter((r) => !parseImages(r.images).length);
        if (removable.length)
          await db.komikChapter.deleteMany({ where: { id: { in: removable.map((r) => r.id) } } });
        result.uuidRemoved += removable.length;
        result.uuidKept += uuidRows.length - removable.length;
        log(`uuid-cleanup ${row.slug} removed=${removable.length} kept=${uuidRows.length - removable.length}`);
      }
    }
    result.chapters += chapterRows.length;
    result.synced++;
    log(`ok ${row.slug} chapters=${detail.chapters.length}`);
    await sleep(delayMs);
  }
  return result;
}
