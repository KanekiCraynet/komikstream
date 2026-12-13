import { isCanonicalChapterId } from "~/lib/chapter-label";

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
  const first = list[0] as Record<string, unknown> | undefined;
  const value = first?.slug ?? first?.chapterId ?? head?.chapterId ?? head?.latestChapter;
  return isCanonicalChapterId(value as string) ? (value as string) : undefined;
}
