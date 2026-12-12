import { useState } from "react";
import { Link } from "react-router";
import { chapterLabelShort, formatRating, imgProxy, isCanonicalChapterId } from "~/lib/chapter-label";

interface MangaCardProps {
  slug: string;
  title: string;
  cover?: string;
  latestChapter?: string;
  latestChapterLabel?: string;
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
  latestChapterLabel,
  type,
  rating,
  chapterCount,
  status,
  genres,
  compact = false,
  eager = false,
}: MangaCardProps) {
  const chapterLabel = latestChapterLabel?.replace(/^Chapter\s+/i, "Ch. ") ?? (isCanonicalChapterId(latestChapter) ? chapterLabelShort(latestChapter, chapterCount ?? "Chapter terbaru") : undefined);
  const latestNum = chapterLabel?.match(/Ch\.\s*([\d.,]+)/)?.[1]?.replace(",", ".");
  // Count shown only when it agrees with the latest number (559 rows vs
  // Ch. 556 read as a bug); otherwise latest label alone is the truth.
  const showCount = !!chapterCount && latestNum !== undefined && Number(latestNum) === chapterCount;
  rating = formatRating(rating);
  const [coverLoaded, setCoverLoaded] = useState(false);

  if (compact) {
    return (
      <Link
        to={`/manga/${slug}`}
        className="ks-focus group flex items-center gap-3 rounded-lg p-1.5 transition hover:bg-hover"
      >
        {cover ? <img referrerPolicy="no-referrer" src={cover} alt={`${title} cover`} width={48} height={64} className="h-16 w-12 shrink-0 rounded-lg border border-white/[0.06] bg-white/[0.07] object-cover" loading={eager ? "eager" : "lazy"} onError={(e)=>{const i=e.currentTarget; if(!i.dataset.proxied){i.dataset.proxied="1"; i.src=imgProxy(cover);}}} /> : <span className="flex h-16 w-12 shrink-0 items-center justify-center rounded-lg bg-elevated text-lg font-extrabold text-white/85" aria-hidden="true">{initials(title)}</span>}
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
    <article className="group flex h-full min-w-0 flex-col rounded-xl border border-border bg-surface p-2.5 transition duration-300 hover:-translate-y-1 hover:border-purple/60">
      <Link to={`/manga/${slug}`} className="ks-focus block rounded-lg">
        <div className={`relative aspect-[3/4] overflow-hidden rounded-lg bg-white/[0.07] ${cover && !coverLoaded ? "animate-pulse" : ""}`}>
          {cover ? (
            <img referrerPolicy="no-referrer"
              src={cover}
              alt={`${title} cover`}
              width={300} height={400}
              ref={(img) => { if (img?.complete && img.naturalWidth > 0) setCoverLoaded(true); }}
              onLoad={() => setCoverLoaded(true)}
              className={`h-full w-full object-cover object-top transition duration-500 group-hover:scale-[1.04] ${coverLoaded ? "opacity-100" : "opacity-0"}`}
              loading={eager ? "eager" : "lazy"} decoding="async" onError={(e)=>{const i=e.currentTarget; if(!i.dataset.proxied){i.dataset.proxied="1"; i.src=imgProxy(cover);} else setCoverLoaded(true);}} fetchPriority={eager ? "high" : undefined}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-3" aria-hidden="true">
              <span className="font-display text-4xl font-extrabold tracking-tight text-purple-soft">{initials(title)}</span>
              <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/40">KuroManga</span>
            </div>
          )}
          {type && (
            <span className="absolute left-2 top-2 rounded-md bg-black/75 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
              {type}
            </span>
          )}
          {rating && (
            <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-1 text-[11px] font-bold text-gold">
              <svg className="h-3 w-3 fill-current" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 5.9 6.5.95-4.7 4.58 1.11 6.47L12 17.4l-5.81 3-1.11-6.47L.38 9.35l6.5-.95z" /></svg>
              {rating}
            </span>
          )}
        </div>
        <h3 className="mt-2.5 truncate text-sm font-semibold leading-5 text-white/95 transition group-hover:text-purple-soft" title={title}>
          {title}
        </h3>
      </Link>
      <p className="mt-0.5 h-5 truncate text-[13px] leading-5 text-muted">{chapterLabel ? `${chapterLabel}${showCount ? ` · ${chapterCount} chapter` : ""}` : "\u00a0"}</p>
      <p className="mt-1 flex h-5 items-center gap-1 truncate text-[13px] leading-5">
          {status ? <span className="truncate text-faint">{status}</span> : <span aria-hidden="true">{"\u00a0"}</span>}
        </p>
      <p className="mt-0.5 h-4 line-clamp-1 text-xs leading-4 text-faint">{genres?.length ? genres.slice(0, 3).join(" · ") : "\u00a0"}</p>
      <div className="h-3 shrink-0" aria-hidden="true" />
      <Link to="/bookmark" aria-label={`Bookmark ${title}`}
        className="ks-focus mt-auto inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-border bg-elevated text-[13px] font-semibold text-white/85 transition hover:border-purple hover:bg-purple hover:text-white">
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M17.593 3.322c1.1.128 1.907 1.077 1.907 2.185V21L12 17.25 4.5 21V5.507c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0 1 11.186 0z" /></svg>
        Bookmark
      </Link>
    </article>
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
  const head = chapters[0] as Record<string, unknown> | undefined;
  const list = Array.isArray(head?.chapters) ? head.chapters : [];
  const first = list[0] as Record<string, unknown> | undefined;
  const value = first?.slug ?? first?.chapterId ?? head?.chapterId ?? head?.latestChapter;
  return isCanonicalChapterId(value as string) ? (value as string) : undefined;
}
