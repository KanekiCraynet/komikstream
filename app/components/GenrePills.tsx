import { useState } from "react";
import { Link } from "react-router";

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
  // Always keep the active genre visible even when collapsed.
  const visible = expanded ? genres
    : [...genres.slice(0, limit), ...genres.slice(limit).filter((g) => g.slug === activeSlug)];
  const hidden = genres.length - visible.length;
  const pill = (active: boolean) =>
    `${fill ? "flex-1 justify-center " : ""}ks-focus inline-flex min-h-11 shrink-0 items-center rounded-full px-3 text-xs font-bold transition ${active ? "bg-purple text-white" : "border border-white/10 bg-white/[0.04] text-white/65 hover:border-purple/50 hover:text-white"}`;
  return (
    <nav className="flex flex-wrap gap-1.5" aria-label="Filter genre">
      {includeAll && (
        <Link to="/manga" aria-current={!activeSlug ? "page" : undefined} className={pill(!activeSlug)}>Semua</Link>
      )}
      {visible.map((genre) => (
        <Link key={genre.slug} to={`/manga?genre=${genre.slug}`}
          aria-current={activeSlug === genre.slug ? "page" : undefined}
          className={pill(activeSlug === genre.slug)}>{genre.name}</Link>
      ))}
      {hidden > 0 && (
        <button type="button" onClick={() => setExpanded(true)} aria-expanded={false}
          className={`${fill ? "flex-1 justify-center " : ""}ks-focus inline-flex min-h-11 shrink-0 items-center rounded-full border border-dashed border-white/20 px-3 text-xs font-bold text-white/55 transition hover:border-purple/50 hover:text-white`}>
          +{hidden} lainnya
        </button>
      )}
      {expanded && genres.length > limit && (
        <button type="button" onClick={() => setExpanded(false)} aria-expanded={true}
          className={`${fill ? "flex-1 justify-center " : ""}ks-focus inline-flex min-h-11 shrink-0 items-center rounded-full border border-dashed border-white/20 px-3 text-xs font-bold text-white/55 transition hover:border-purple/50 hover:text-white`}>
          Sembunyikan
        </button>
      )}
    </nav>
  );
}
