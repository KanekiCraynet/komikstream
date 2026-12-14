import { chapterNumber, isCanonicalChapterId } from "~/lib/chapter-label";

export function initials(title: string): string {
  return title.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "K";
}
export function getCover(chapters: unknown): string | undefined {
  if (!Array.isArray(chapters)) return undefined;
  for (const item of chapters) {
    if (typeof item !== "object" || item === null) continue;
    const obj = item as Record<string, unknown>;
    for (const key of ["cover", "coverImage", "coverPortrait", "thumbnail", "image", "poster", "coverUrl"]) {
      const value = obj[key];
      if (typeof value === "string" && value.startsWith("https://")) return value;
    }
  }
  return undefined;
}

export function getLatestChapter(chapters: unknown): string | undefined {
  if (!Array.isArray(chapters)) return undefined;
  const head = chapters[0] as Record<string, unknown> | undefined;
  const list = Array.isArray(head?.chapters) ? head.chapters : [];
  // Max chapter number wins, not list head (ascending lists exist).
  const ranked = (list as Record<string, unknown>[])
    .map((c) => ({ c, n: typeof c.number === "number" ? c.number
      : chapterNumber([c.title as string, c.slug as string]) ?? -1 }))
    .sort((a, b) => b.n - a.n)[0]?.c;
  const value = ranked?.slug ?? ranked?.chapterId ?? head?.chapterId ?? head?.latestChapter;
  return isCanonicalChapterId(value as string) ? (value as string) : undefined;
}

/** Hero synopsis: pre-truncate so line-clamp never strands a comma
 *  before its ellipsis ("…,"). Strips trailing punctuation, adds
 *  one ellipsis only when actually truncated. */
export function truncateSynopsis(text: string | undefined, max = 220): string {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return "Sinopsis belum tersedia untuk judul ini.";
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const atWord = cut.slice(0, cut.lastIndexOf(" ") > 0 ? cut.lastIndexOf(" ") : max);
  return `${atWord.replace(/[\s,;:.\-–—]+$/, "")}…`;
}
