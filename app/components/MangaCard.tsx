import { Link } from "react-router";
import { chapterLabelShort, formatRating, imgProxy, isCanonicalChapterId } from "~/lib/chapter-label";
import BookmarkButton from "~/components/BookmarkButton";
import { initials } from "~/lib/manga-card-helpers";
import { displayTitle } from "~/lib/title";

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
  /** Active genre filter name/slug: shown first on the card. */
  activeGenre?: string | null;
  compact?: boolean;
  eager?: boolean;
}

export default function MangaCard({
  slug,
  title: rawTitle,
  cover,
  latestChapter,
  latestChapterLabel,
  type,
  rating,
  chapterCount,
  status,
  genres,
  activeGenre,
  compact = false,
  eager = false,
}: MangaCardProps) {
  const title = displayTitle(rawTitle);
  // Uniform everywhere: "Ch. N" only. The old "Ch. 112 · 112 chapter"
  // suffix appeared on some cards and not others (count==latest only),
  // which read as inconsistent data. chapterCount stays a prop for
  // callers but is no longer rendered on cards.
  void chapterCount;
  const chapterLabel = latestChapterLabel
    ? chapterLabelShort(latestChapterLabel)
    : isCanonicalChapterId(latestChapter) ? chapterLabelShort(latestChapter) : undefined;
  rating = formatRating(rating);
  const orderedGenres = genres?.length
    ? [...genres].sort((a, b) => Number(b.toLowerCase().replace(/[^a-z0-9]+/g, "-") === (activeGenre ?? "").toLowerCase())
        - Number(a.toLowerCase().replace(/[^a-z0-9]+/g, "-") === (activeGenre ?? "").toLowerCase()))
    : genres;

  if (compact) {
    return (
      <Link
        to={`/manga/${slug}`}
        className="ks-focus group flex items-center gap-3 rounded-lg p-1.5 transition hover:bg-hover"
      >
        {cover ? <img referrerPolicy="no-referrer" src={cover} alt={`${title} cover`} width={48} height={64} className="h-16 w-12 shrink-0 rounded-lg border border-white/[0.06] bg-white/[0.07] object-cover" loading={eager ? "eager" : "lazy"} onError={(e)=>{const i=e.currentTarget; if(!i.dataset.proxied){i.dataset.proxied="1"; i.src=imgProxy(cover);}}} /> : <span className="flex h-16 w-12 shrink-0 items-center justify-center rounded-lg bg-elevated text-lg font-extrabold text-muted" aria-hidden="true">{initials(title)}</span>}
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-1 text-sm font-semibold text-white transition group-hover:text-purple-soft">
            {title}
          </h3>
          {chapterLabel && <p className="mt-0.5 text-xs text-faint">{chapterLabel}</p>}
        </div>
      </Link>
    );
  }

  return (
    <article className="group flex h-full min-w-0 flex-col rounded-xl border border-border bg-surface p-2.5 transition duration-300 hover:-translate-y-1 hover:border-purple/60">
      <Link to={`/manga/${slug}`} className="ks-focus block rounded-lg">
        <div className="relative aspect-[3/4] overflow-hidden rounded-lg bg-white/[0.07]">
          {cover ? (
            <img referrerPolicy="no-referrer"
              src={cover}
              alt={`${title} cover`}
              width={300} height={400}
              className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.04]"
              loading={eager ? "eager" : "lazy"} decoding="async" onError={(e)=>{const i=e.currentTarget; if(!i.dataset.proxied){i.dataset.proxied="1"; i.src=imgProxy(cover);}}} fetchPriority={eager ? "high" : undefined}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-3" aria-hidden="true">
              <span className="font-display text-4xl font-extrabold tracking-tight text-purple-soft">{initials(title)}</span>
              <span className="text-micro font-bold uppercase tracking-[0.2em] text-faint">KuroManga</span>
            </div>
          )}
          {type && (
            <span className="absolute left-2 top-2 rounded-md bg-black/75 px-2 py-1 text-micro font-bold uppercase tracking-wider text-white">
              {type}
            </span>
          )}
          {rating && (
            <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-1 text-micro font-bold text-gold">
              <svg className="h-3 w-3 fill-current" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 5.9 6.5.95-4.7 4.58 1.11 6.47L12 17.4l-5.81 3-1.11-6.47L.38 9.35l6.5-.95z" /></svg>
              {rating}
            </span>
          )}
        </div>
        <h3 className="mt-2.5 truncate text-sm font-semibold leading-5 text-white transition group-hover:text-purple-soft" title={title}>
          {title}
        </h3>
      </Link>
      <p className="mt-0.5 h-5 truncate text-meta leading-5 text-muted">{chapterLabel && isCanonicalChapterId(latestChapter)
        ? <Link to={`/${latestChapter}`} className="ks-focus inline-flex min-h-5 items-center rounded font-semibold text-purple-soft hover:text-white" aria-label={`${title} ${chapterLabel}`}>{chapterLabel}</Link>
        : chapterLabel ?? "\u00a0"}</p>
      <p className="mt-1 flex h-5 items-center gap-1 truncate text-meta leading-5">
          {status ? <span className="truncate text-faint">{status}</span> : <span aria-hidden="true">{"\u00a0"}</span>}
        </p>
      <p className="mt-0.5 h-4 line-clamp-1 text-xs leading-4 text-faint">{orderedGenres?.length ? <><span className="sr-only">Genre: </span>{orderedGenres.slice(0, 3).join(" · ")}</> : "\u00a0"}</p>
      <div className="h-3 shrink-0" aria-hidden="true" />
      <BookmarkButton slug={slug} title={title} cover={cover} chapterLabel={chapterLabel} />
    </article>
  );
}
