import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { genreHref } from "~/lib/catalog";
import { genreSlugify } from "~/lib/manga-types";

/** Compact genre pill row: shows `limit` pills (~2 rows) with a
 *  show-more toggle instead of an unbalanced wall of pills. */
export default function GenrePills({ genres, limit = 14, activeSlug, includeAll = false, fill = false }: {
  genres: { name: string; slug: string }[];
  limit?: number;
  activeSlug?: string | null;
  includeAll?: boolean;
  fill?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [searchParams] = useSearchParams();
  // Active state must survive combined filters and slug spelling
  // variants: compare canonical slugs, fall back to the URL itself.
  const active = genreSlugify(activeSlug ?? searchParams.get("genre")) || null;
  const isActive = (slug: string) => active === genreSlugify(slug);
  // Always keep the active genre visible even when collapsed.
  const visible = expanded ? genres
    : [...genres.slice(0, limit), ...genres.slice(limit).filter((g) => isActive(g.slug))];
  const hidden = genres.length - visible.length;
  // fill kept for API compat; pills never stretch (last row ballooned).
  void fill;
  const pill = (active: boolean) =>
    `ks-focus inline-flex min-h-12 shrink-0 items-center rounded-full px-3 text-xs font-bold transition ${active ? "bg-purple text-white ring-2 ring-white/40" : "border border-white/10 bg-white/[0.04] text-faint hover:border-purple/50 hover:text-white"}`;
  return (
    <nav className="flex flex-wrap gap-1.5" aria-label="Filter genre">
      {includeAll && (
        <Link to={genreHref(searchParams, null)} data-focus-key="genre:all" aria-current={!active ? "page" : undefined} className={pill(!active)}>Semua</Link>
      )}
      {visible.map((genre) => (
        <Link key={genre.slug} to={genreHref(searchParams, genre.slug)}
          data-focus-key={`genre:${genreSlugify(genre.slug)}`}
          aria-current={isActive(genre.slug) ? "page" : undefined}
          className={pill(isActive(genre.slug))}>{genre.name}</Link>
      ))}
      {hidden > 0 && (
        <button type="button" onClick={() => setExpanded(true)} aria-expanded={false}
          className="ks-focus inline-flex min-h-12 shrink-0 items-center rounded-full border border-dashed border-white/20 px-3 text-xs font-bold text-muted transition hover:border-purple/50 hover:text-white">
          +{hidden} lainnya
        </button>
      )}
      {expanded && genres.length > limit && (
        <button type="button" onClick={() => setExpanded(false)} aria-expanded={true}
          className="ks-focus inline-flex min-h-12 shrink-0 items-center rounded-full border border-dashed border-white/20 px-3 text-xs font-bold text-muted transition hover:border-purple/50 hover:text-white">
          Sembunyikan
        </button>
      )}
    </nav>
  );
}
