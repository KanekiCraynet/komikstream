import { Link } from "react-router";
import TrendingRail from "~/components/TrendingRail";
import { getCover, initials } from "~/lib/manga-card-helpers";
import { mergeMetadata } from "~/lib/manga-types";
import { SectionIcon, Stars } from "./Stars";
import { chSlug, labelChapter, type HomeCardItem } from "./shared";

export default function TrendingSection({ items }: { items: HomeCardItem[] }) {
  return (
    <>
    {/* TRENDING HEADER */}
    <section aria-labelledby="trending-heading" className="ks-panel">
      <div className="ks-section-head">
        <h2 id="trending-heading" className="ks-section-title"><SectionIcon d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5z" />Trending</h2>
        <Link to="/manga" className="ks-focus ks-pill-action">Semua komik</Link>
      </div>
      {/* TRENDING CARD RAIL */}
      <TrendingRail>
        {items.map((item) => {
          const m = mergeMetadata(item.chapters, item.genres);
          const slug = item.topChapters[0]?.slug ?? chSlug(item);
          return (
            <div key={item.id} className="w-[38vw] max-w-[160px] flex-shrink-0 sm:w-[160px] lg:w-[calc((100%-3rem)/5)] lg:max-w-none">
              <div className="group">
              <Link
                to={`/manga/${item.slug}`}
                className="ks-focus block cursor-pointer rounded-lg"
                aria-label={`Detail ${item.title}`}
              >
                <div className="relative aspect-[3/4] overflow-hidden rounded-lg border border-border bg-white/[0.07] transition duration-300 group-hover:-translate-y-1 group-hover:border-purple/60">
                  {getCover(item.chapters) ? (
                    <img referrerPolicy="no-referrer"
                      src={getCover(item.chapters)!}
                      alt={item.title}
                      className="h-full w-full bg-white/[0.07] object-cover object-top transition duration-500 group-hover:scale-[1.06]"
                      loading="lazy"
                      draggable={false}
                    />
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center gap-1 bg-elevated" aria-hidden="true"><span className="font-display text-3xl font-extrabold text-purple-soft">{initials(item.title)}</span><span className="text-micro font-bold uppercase tracking-[0.2em] text-faint">KuroManga</span></div>
                  )}
                </div>
                <span className="mt-2 line-clamp-2 block min-h-10 text-sm font-semibold leading-5 text-white transition-colors group-hover:text-purple-soft">
                  {item.title}
                </span>
              </Link>
                  <span className="mt-0.5 block h-5 truncate text-meta leading-5 text-muted">{slug
                    ? <Link to={`/${slug}`} className="ks-focus inline-flex min-h-5 items-center rounded font-semibold text-purple-soft hover:text-white" aria-label={`${item.title} ${item.topChapters[0]?.label ?? labelChapter(slug)}`}>{item.topChapters[0]?.label ?? labelChapter(slug)}</Link>
                    : "\u00a0"}</span>
                  <div className="mt-0.5 flex h-4 items-center text-xs font-bold text-muted">
                    {m.rating ? <div className="flex items-center gap-0.5"><Stars rating={m.rating} /><span className="ml-1 text-xs text-muted">{m.rating}</span></div> : <span aria-hidden="true">{"\u00a0"}</span>}
                  </div>
              </div>
            </div>
          );
        })}
      </TrendingRail>
    </section>
    </>
  );
}
