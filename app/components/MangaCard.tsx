import { Link } from "react-router";

interface MangaCardProps {
  slug: string;
  title: string;
  cover?: string;
  latestChapter?: string;
  type?: string;
  compact?: boolean;
}

export default function MangaCard({
  slug,
  title,
  cover,
  latestChapter,
  type,
  compact = false,
}: MangaCardProps) {
  const chapterLabel = latestChapter
    ? latestChapter.replace(/^[a-z0-9-]+-chapter-/i, "Ch. ").replace(/^chapter-/i, "Ch. ")
    : undefined;

  if (compact) {
    return (
      <Link
        to={`/manga/${slug}`}
        className="ks-focus group flex items-center gap-3 rounded-lg p-1.5 transition hover:bg-hover"
      >
        <img
          src={cover ?? "/favicon.svg"}
          alt={`${title} cover`}
          className="h-16 w-12 shrink-0 rounded-lg border border-white/[0.06] object-cover"
          loading="lazy"
        />
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-1 text-sm font-semibold text-white transition group-hover:text-purple-soft">
            {title}
          </h3>
          {chapterLabel && <p className="mt-0.5 text-xs text-white/45">{chapterLabel}</p>}
        </div>
      </Link>
    );
  }

  return (
    <Link
      to={`/manga/${slug}`}
      className="ks-focus group block min-w-0 rounded-2xl transition duration-300 hover:-translate-y-1.5"
    >
      <div className="relative aspect-[3/4] overflow-hidden rounded-2xl border border-white/[0.07] bg-surface shadow-[0_8px_24px_rgb(0_0_0/0.35)] transition duration-300 group-hover:border-purple/60 group-hover:shadow-[0_20px_44px_rgb(139_61_255/0.28)]">
        {cover ? (
          <img
            src={cover}
            alt={`${title} cover`}
            className="h-full w-full object-cover object-top transition duration-500 group-hover:scale-[1.06]"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full items-end bg-gradient-to-br from-purple/25 via-surface to-black p-3">
            <span className="line-clamp-3 text-base font-bold leading-tight text-white/80">{title}</span>
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/90 to-transparent" />
        {type && (
          <span className="absolute left-2 top-2 rounded-full bg-purple px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white shadow">
            {type}
          </span>
        )}
        {chapterLabel && (
          <span className="absolute bottom-2 left-2 rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-sm">
            {chapterLabel}
          </span>
        )}
      </div>
      <div className="px-0.5 pt-3">
        <h3 className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-5 text-white/90 transition group-hover:text-purple-soft">
          {title}
        </h3>
      </div>
    </Link>
  );
}

export function getCover(chapters: unknown): string | undefined {
  if (!Array.isArray(chapters)) return undefined;
  for (const item of chapters) {
    if (typeof item !== "object" || item === null) continue;
    const obj = item as Record<string, unknown>;
    for (const key of ["cover", "coverImage", "coverPortrait", "thumbnail", "image"]) {
      const value = obj[key];
      if (typeof value === "string" && value.length > 0) return value;
    }
  }
  return undefined;
}

export function getLatestChapter(chapters: unknown): string | undefined {
  if (!Array.isArray(chapters)) return undefined;
  const chapter = chapters.find(
    (item): item is { chapterId?: unknown; slug?: unknown; chapter?: unknown } =>
      typeof item === "object" && item !== null,
  );
  const value = chapter?.chapterId ?? chapter?.slug ?? chapter?.chapter;
  if (typeof value !== "string" || value.length === 0) return undefined;
  return value.replace(/^[a-z0-9-]+-chapter-/i, "Ch. ").replace(/^chapter-/i, "Ch. ");
}
