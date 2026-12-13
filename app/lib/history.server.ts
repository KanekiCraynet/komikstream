import { prisma } from "./db.server";
import { canonicalChapterKey } from "./chapter-label";
import { seriesSlugFromChapterId, titleFromChapterId } from "./progress";
import { displayTitle } from "./title";

export interface EnrichedHistory {
  chapterId: string; title: string; detailHref?: string; totalPages?: number;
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
    select: { chapterId: true, images: true, komik: { select: { slug: true, title: true } } },
  });
  const byExact = new Map(chapters.map((c) => [c.chapterId, c]));
  const missing = contentIds.filter((id) => !byExact.has(id));
  const slugs = [...new Set(missing.map(seriesSlugFromChapterId).filter(Boolean))];
  const komiks = slugs.length
    ? await prisma.komik.findMany({ where: { slug: { in: slugs } }, select: { id: true, slug: true, title: true } })
    : [];
  const bySlug = new Map(komiks.map((k) => [k.slug, k]));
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
  const variantRows = variantIds.size
    ? await prisma.komikChapter.findMany({
        where: { chapterId: { in: [...variantIds.values()] } },
        select: { chapterId: true, images: true },
      })
    : [];
  const imagesById = new Map(variantRows.map((r) => [r.chapterId, r.images]));
  for (const id of contentIds) {
    const exact = byExact.get(id);
    const komik = exact?.komik ?? bySlug.get(seriesSlugFromChapterId(id));
    const images = exact?.images ?? imagesById.get(variantIds.get(id) ?? "");
    out.set(id, {
      chapterId: variantIds.get(id) ?? id,
      title: displayTitle(komik?.title) || titleFromChapterId(id),
      detailHref: komik ? `/manga/${komik.slug}` : undefined,
      totalPages: Array.isArray(images) && images.length ? images.length : undefined,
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
