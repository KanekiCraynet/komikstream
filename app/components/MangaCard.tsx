import { Link } from "react-router";
import { chapterLabelShort, imgProxy } from "~/lib/chapter-label";

interface MangaCardProps {
  slug: string;
  title: string;
  cover?: string;
  latestChapter?: string;
  type?: string;
  rating?: string;
  chapterCount?: number;
  status?: string;
  genres?: string[];
  compact?: boolean;
  eager?: boolean;
}

export default function MangaCard({
  slug,
  title,
  cover,
  latestChapter,
  type,
  rating,
  chapterCount,
  status,
  genres,
  compact = false,
  eager = false,
}: MangaCardProps) {
  const chapterLabel = latestChapter ? chapterLabelShort(latestChapter) : undefined;

  if (compact) {
    return (
      <Link
        to={`/manga/${slug}`}
        className="ks-focus group flex items-center gap-3 rounded-lg p-1.5 transition hover:bg-hover"
      >
        {cover ? <img referrerPolicy="no-referrer" src={cover} alt={`${title} cover`} width={48} height={64} className="h-16 w-12 shrink-0 rounded-lg border border-white/[0.06] bg-elevated object-cover" loading={eager ? "eager" : "lazy"} onError={(e)=>{const i=e.currentTarget; if(!i.dataset.proxied){i.dataset.proxied="1"; i.src=imgProxy(cover);}}} /> : <span className="flex h-16 w-12 shrink-0 items-center justify-center rounded-lg bg-elevated text-lg font-extrabold text-white/85" aria-hidden="true">{initials(title)}</span>}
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
      className="ks-focus group block min-w-0 rounded-xl transition duration-300 hover:-translate-y-1"
    >
      <div className="relative aspect-[3/4] overflow-hidden rounded-xl border border-white/[0.08] bg-surface transition duration-300 group-hover:border-purple/60">
        {cover ? (
          <img referrerPolicy="no-referrer"
            src={cover}
            alt={`${title} cover`}
            width={300} height={400}
            className="h-full w-full bg-elevated object-cover object-top transition duration-500 group-hover:scale-[1.04]"
            loading={eager ? "eager" : "lazy"} onError={(e)=>{const i=e.currentTarget; if(!i.dataset.proxied){i.dataset.proxied="1"; i.src=imgProxy(cover);}}} fetchPriority={eager ? "high" : undefined}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 bg-elevated p-3" aria-hidden="true">
            <span className="font-display text-4xl font-extrabold tracking-tight text-purple-soft">{initials(title)}</span>
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/40">KomikStream</span>
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/90 to-transparent" />
        {type && (
          <span className="absolute left-2 top-2 rounded-md bg-black/75 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
            {type}
          </span>
        )}
        {chapterLabel && (
          <span className="absolute bottom-2 left-2 rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-sm">
            {chapterLabel}
          </span>
        )}
      </div>
      <div className="px-0.5 pt-2.5">
        <h3 className="line-clamp-2 min-h-10 text-sm font-semibold leading-5 text-white/90 transition group-hover:text-purple-soft">
          {title}
        </h3>
        {(rating || chapterCount || status) && (
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted">
            {rating && <span className="font-bold text-gold">★ {rating}</span>}
            {chapterCount ? <span>{chapterCount} chapter</span> : null}
            {status && <span>{status}</span>}
          </p>
        )}
        {genres?.length ? (
          <p className="mt-0.5 line-clamp-1 text-xs text-faint">{genres.slice(0, 3).join(" · ")}</p>
        ) : null}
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
  return value;
}
