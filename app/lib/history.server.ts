import { prisma } from "./db.server";
import { canonicalChapterKey, chapterNumber } from "./chapter-label";
import { seriesSlugFromChapterId, titleFromChapterId } from "./progress";
import { displayTitle } from "./title";
import { getCover } from "./manga-card-helpers";

export interface EnrichedHistory {
  chapterId: string; title: string; detailHref?: string; totalPages?: number; cover?: string;
  isLatestChapter?: boolean;
}

/** Resolve title/detail/total for history contentIds, backfilling rows
 *  whose chapter row is missing or stored under a slug variant
 *  (numeric prefix / leading zeros): match by canonical chapter key
 *  within the series, so totalPages survives variant slugs. */
export async function enrichHistory(contentIds: string[]): Promise<Map<string, EnrichedHistory>> {
  const out = new Map<string, EnrichedHistory>();
  if (!contentIds.length) return out;
  const chapters = await prisma.komikChapter.findMany({
    where: { chapterId: { in: contentIds } },
    select: { chapterId: true, images: true, komik: { select: { slug: true, title: true, chapters: true } } },
  });
  const byExact = new Map(chapters.map((c) => [c.chapterId, c]));
  const missing = contentIds.filter((id) => !byExact.has(id));
  const slugs = [...new Set(missing.map(seriesSlugFromChapterId).filter(Boolean))];
  // Optional-"the" slug variants resolve to the stored series slug.
  const slugVariants = [...new Set(slugs.flatMap((s) => [s,
    s.replace(/(^|-)the(?=-|$)/g, "$1").replace(/-{2,}/g, "-").replace(/^-|-$/g, ""),
    s.replace(/-of-(?!the-)/, "-of-the-")]))];
  const komiks = slugs.length
    ? await prisma.komik.findMany({ where: { slug: { in: slugVariants } }, select: { id: true, slug: true, title: true, chapters: true } })
    : [];
  const canonSlug = (s: string) => s.replace(/(^|-)the(?=-|$)/g, "$1").replace(/-{2,}/g, "-").replace(/^-|-$/g, "");
  const bySlug = new Map(komiks.map((k) => [canonSlug(k.slug), k]));
  // Variant chapter rows for missing ids, matched by canonical key.
  const variantIds = new Map<string, string>();
  if (komiks.length) {
    const rows = await prisma.komikChapter.findMany({
      where: { komikId: { in: komiks.map((k) => k.id) } },
      select: { chapterId: true },
    });
    const byKey = new Map(rows.map((r) => [canonicalChapterKey(r.chapterId), r.chapterId]));
    for (const id of missing) {
      const hit = byKey.get(canonicalChapterKey(id));
      if (hit) variantIds.set(id, hit);
    }
  }
  const komikIds = [...new Set([...chapters.map((c) => c.komik?.slug), ...komiks.map((k) => k.slug)].filter(Boolean))] as string[];
  const latestBySlug = new Map<string, number>();
  if (komikIds.length) {
    const all = await prisma.komikChapter.findMany({
      where: { komik: { slug: { in: komikIds } } },
      select: { chapterId: true, komik: { select: { slug: true } } },
    });
    for (const r of all) {
      const n = chapterNumber(r.chapterId) ?? -1;
      if (n > (latestBySlug.get(r.komik.slug) ?? -1)) latestBySlug.set(r.komik.slug, n);
    }
  }
  const variantRows = variantIds.size
    ? await prisma.komikChapter.findMany({
        where: { chapterId: { in: [...variantIds.values()] } },
        select: { chapterId: true, images: true },
      })
    : [];
  const imagesById = new Map(variantRows.map((r) => [r.chapterId, r.images]));
  for (const id of contentIds) {
    const exact = byExact.get(id);
    const komik = exact?.komik ?? bySlug.get(canonSlug(seriesSlugFromChapterId(id)));
    const images = exact?.images ?? imagesById.get(variantIds.get(id) ?? "");
    out.set(id, {
      chapterId: variantIds.get(id) ?? id,
      title: displayTitle(komik?.title) || titleFromChapterId(id),
      detailHref: komik ? `/manga/${komik.slug}` : undefined,
      cover: getCover(komik?.chapters),
      totalPages: Array.isArray(images) && images.length ? images.length : undefined,
      isLatestChapter: komik ? (chapterNumber(variantIds.get(id) ?? id) ?? -1) >= (latestBySlug.get(komik.slug) ?? Infinity) : undefined,
    });
  }
  return out;
}

/** Canonical stored chapterId for an incoming history write, so variant
 *  slugs upsert one row instead of accumulating duplicates. */
export async function canonicalHistoryId(contentId: string): Promise<string> {
  const enriched = await enrichHistory([contentId]);
  return enriched.get(contentId)?.chapterId ?? contentId;
}
