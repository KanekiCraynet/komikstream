import { Link } from "react-router";

interface MangaCardProps {
  slug: string;
  title: string;
  cover?: string;
  latestChapter?: string;
  type?: string;
  compact?: boolean;
  eager?: boolean;
}

export default function MangaCard({
  slug,
  title,
  cover,
  latestChapter,
  type,
  compact = false,
  eager = false,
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
        {cover ? <img src={cover} alt={`${title} cover`} width={48} height={64} className="h-16 w-12 shrink-0 rounded-lg border border-white/[0.06] bg-elevated object-cover" loading={eager ? "eager" : "lazy"} /> : <span className="flex h-16 w-12 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-purple/50 to-black text-lg font-black text-white/85" aria-hidden="true">{initials(title)}</span>}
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
            width={300} height={400}
            className="h-full w-full animate-pulse bg-elevated object-cover object-top transition duration-500 group-hover:scale-[1.06]"
            loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-purple/40 via-surface to-black p-3" aria-hidden="true">
            <span className="text-4xl font-black tracking-tight text-white/90">{initials(title)}</span>
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/40">KomikStream</span>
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
        <h3 className="line-clamp-2 h-10 text-sm font-semibold leading-5 text-white/90 transition group-hover:text-purple-soft">
          {title}
        </h3>
      </div>
    </Link>
  );
}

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
  const chapter = chapters.find(
    (item): item is { chapterId?: unknown; slug?: unknown; chapter?: unknown } =>
      typeof item === "object" && item !== null,
  );
  const value = chapter?.chapterId ?? chapter?.slug ?? chapter?.chapter;
  if (typeof value !== "string" || value.length === 0) return undefined;
  return value.replace(/^[a-z0-9-]+-chapter-/i, "Ch. ").replace(/^chapter-/i, "Ch. ");
}
