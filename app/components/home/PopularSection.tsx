import { useState } from "react";
import { Link } from "react-router";
import { formatRating } from "~/lib/chapter-label";
import { extractGenres, mergeMetadata } from "~/lib/manga-types";
import { getCover } from "~/lib/manga-card-helpers";
import { SectionIcon, Stars } from "./Stars";
import { chSlug, type PopularItem } from "./shared";

/** Tab order in the sidebar; index = rankingPeriod state in the component. */
const POPULAR_PERIODS = [
  { key: "weekly", label: "Mingguan", empty: "Belum ada data.", note: "Bacaan 7 hari, dilengkapi rating tertinggi." },
  { key: "monthly", label: "Bulanan", empty: "Belum ada data.", note: "Bacaan 30 hari, dilengkapi pembaca terbanyak." },
  { key: "allTime", label: "Sepanjang waktu", empty: "Belum ada data.", note: "Bookmark, dilengkapi chapter terbanyak." },
] as const;

export default function PopularSection({
  popular,
}: {
  popular: { weekly: PopularItem[]; monthly: PopularItem[]; allTime: PopularItem[] };
}) {
  const [rankingPeriod, setRankingPeriod] = useState(0);
  const popularLists = [popular.weekly, popular.monthly, popular.allTime];
  const popularList = popularLists[rankingPeriod] ?? [];
  return (
    <>
    <section className="ks-panel" aria-labelledby="popular-heading">
    <div className="mb-3">
      <div className="ks-section-head !mb-3">
        <h2 id="popular-heading" className="ks-section-title"><SectionIcon d="M8 21h8m-4-4v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a2 2 0 0 0 2 4h1m10-4h3a2 2 0 0 1-2 4h-1" />Populer</h2>
      </div>
      <div className="grid h-12 w-full grid-cols-3 gap-1 rounded-lg border border-border bg-ink/40 p-1" role="tablist" aria-label="Periode popular">
        {POPULAR_PERIODS.map(({ label: period }, index) => (
          <button
            key={period}
            type="button"
            role="tab"
            aria-selected={rankingPeriod === index}
            aria-label={period}
            onClick={() => setRankingPeriod(index)}
            onKeyDown={(event) => {
              if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
              event.preventDefault();
              const next = event.key === "Home" ? 0 : event.key === "End" ? POPULAR_PERIODS.length - 1
                : (index + (event.key === "ArrowRight" ? 1 : -1) + POPULAR_PERIODS.length) % POPULAR_PERIODS.length;
              setRankingPeriod(next);
              event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
            }}
            className={`ks-focus flex cursor-pointer items-center justify-center whitespace-nowrap rounded-md px-2 text-xs font-semibold transition ${rankingPeriod === index ? "bg-purple text-white" : "text-muted hover:text-white"}`}
          >
            {period === "Sepanjang waktu" ? "Semua" : period}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-faint">{POPULAR_PERIODS[rankingPeriod]?.note}</p>
    </div>
    {popularList.length ? (
      <ol className="flex flex-col">
        {popularList.map((item, index) => {
          const meta = mergeMetadata(item.chapters, item.genres);
          const popGenres = (meta.genres?.map((g) => g.title ?? g.name).filter(Boolean) as string[] | undefined)?.length ? meta.genres!.map((g) => g.title ?? g.name).filter(Boolean) as string[] : extractGenres(item.genres).map((g) => g.name);
          return (
            <li key={item.id}>
              <Link
                to={chSlug(item) ? `/${chSlug(item)}` : `/manga/${item.slug}`}
                className="ks-focus group relative flex cursor-pointer gap-3.5 border-b border-border/60 py-3 transition last:border-b-0 hover:bg-white/[0.02]"
              >
                <div className="relative flex-shrink-0">
                  <div className="overflow-hidden rounded-md">
                    {getCover(item.chapters) ? (
                      <img referrerPolicy="no-referrer"
                        src={getCover(item.chapters)!}
                        alt={item.title}
                        className="h-[74px] w-14 bg-white/[0.07] object-cover transition-transform duration-300 group-hover:scale-105"
                        loading="lazy"
                      />
                    ) : (
                      <div className="h-[74px] w-14 bg-elevated" />
                    )}
                  </div>
                  <span className={`absolute -left-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full text-xs font-extrabold shadow-lg ${index < 3 ? "bg-purple text-white" : "bg-elevated text-faint border border-white/10"}`}>{index + 1}</span>
                </div>
                <div className="min-w-0 flex-1 overflow-hidden">
                  <span className="line-clamp-2 block min-h-10 text-sm font-bold leading-5 text-white transition-colors group-hover:text-purple-soft">
                    {item.title}
                  </span>
                  <p className="mt-1 line-clamp-1 h-4 text-xs leading-4 text-faint">
                    {popGenres.length > 0 && <><span>Genre: </span><span className="font-semibold text-muted">{popGenres.slice(0, 3).join(", ")}</span></>}
                  </p>
                  <div className="mt-1 flex h-4 items-center">
                    {formatRating(meta.rating) && <><div className="flex items-center gap-0.5"><Stars rating={formatRating(meta.rating)} /></div><span className="ml-1.5 text-xs font-bold text-gold">{formatRating(meta.rating)}</span></>}
                  </div>
                </div>
              </Link>
            </li>
          );
        })}
      </ol>
    ) : (
      <div className="py-6 text-center"><p className="text-xs text-faint">{POPULAR_PERIODS[rankingPeriod]?.empty ?? "Belum ada data."}</p><Link to="/manga" className="ks-focus ks-btn-ghost mt-4">Jelajahi katalog</Link></div>
    )}

    </section>
    </>
  );
}
