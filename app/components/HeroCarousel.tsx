import { useEffect, useState } from "react";
import { Link } from "react-router";

export interface HeroSlide {
  id: number | string;
  href: string;
  title: string;
  cover?: string;
  rating?: string;
  chapterLabel?: string;
  genres?: string[];
  synopsis?: string;
  status?: string;
  chapterCount?: number;
  detailHref: string;
}

/** Featured hero: one spotlight title with blurred cover backdrop and a
 *  thumbnail selector strip. Auto-advances, pauses on hover/focus. */
export default function HeroCarousel({ slides }: { slides: HeroSlide[] }) {
  const [selected, setSelected] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || slides.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(
      () => setSelected((value) => (value + 1) % slides.length),
      6000,
    );
    return () => clearInterval(timer);
  }, [paused, slides.length]);

  if (!slides.length) return null;
  const active = slides[selected] ?? slides[0];

  return (
    <section
      className="relative isolate overflow-hidden"
      aria-label="Komik unggulan"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      {active.cover && (
        <img
          key={active.id}
          src={active.cover}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 -z-10 h-full w-full scale-110 object-cover object-[center_20%] opacity-45 blur-2xl"
        />
      )}
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-ink via-ink/75 to-ink/25" />
      <div className="absolute inset-x-0 bottom-0 -z-10 h-32 bg-gradient-to-t from-ink to-transparent" />

      <div className="ks-container pb-8 pt-8 sm:pt-14"><div>
        <div key={active.id} className="ks-fade-up flex items-end gap-4 sm:gap-8 lg:gap-10">
          <Link
            to={active.detailHref}
            className="ks-focus group block w-24 shrink-0 overflow-hidden rounded-xl border border-white/15 min-[400px]:w-28 sm:w-40 md:w-52"
            aria-label={`Lihat detail ${active.title}`}
          >
            {active.cover ? (
              <img
                src={active.cover}
                alt={`${active.title} cover`}
                className="aspect-[3/4] w-full object-cover transition duration-500 group-hover:scale-[1.04]"
                loading="eager"
              />
            ) : (
              <div className="flex aspect-[3/4] flex-col items-center justify-center gap-2 bg-elevated" aria-hidden="true"><span className="font-display text-4xl font-extrabold text-purple-soft">{active.title.split(/\s+/).slice(0,2).map(w=>w[0]?.toUpperCase()).join("")}</span></div>
            )}
          </Link>

          <div className="min-w-0 flex-1 pb-1">
            <p className="ks-eyebrow">Unggulan minggu ini</p>
            <h1 className="mt-2.5 line-clamp-3 font-display text-[1.75rem] font-extrabold leading-[1.12] tracking-tight min-[400px]:text-[2rem] sm:line-clamp-2 sm:min-h-[2.24em] sm:text-5xl lg:text-6xl">
              {active.title}
            </h1>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-white/70">
              {active.rating && (
                <span className="inline-flex items-center gap-1.5 font-bold text-gold">
                  <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 5.9 6.5.95-4.7 4.58 1.11 6.47L12 17.4l-5.81 3-1.11-6.47L.38 9.35l6.5-.95z" /></svg>
                  {active.rating}
                </span>
              )}
              {active.chapterLabel && <span>{active.chapterLabel} terbaru</span>}
              {active.genres?.slice(0, 3).map((genre) => (
                <span key={genre} className="rounded-full border border-white/15 px-2.5 py-0.5 text-xs">
                  {genre}
                </span>
              ))}
            </div>
            <p className="mt-3 line-clamp-3 max-w-2xl text-sm leading-6 text-white/65 sm:mt-4 sm:min-h-[4.5rem] sm:text-base sm:leading-7">
              {active.synopsis ??
                [active.genres?.slice(0, 3).join(", "), active.status, active.chapterCount ? `${active.chapterCount} chapter tersedia` : "Segera hadir di KuroManga"]
                  .filter(Boolean)
                  .join(" · ")}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              {active.chapterCount ? (
                <Link to={active.href} className="ks-focus ks-btn-primary">
                  <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>
                  Mulai baca
                </Link>
              ) : (
                <Link to={active.detailHref} className="ks-focus ks-btn-primary">
                  Lihat detail
                </Link>
              )}
              <Link to="/manga" className="ks-focus ks-btn-ghost">
                Jelajahi katalog
              </Link>
            </div>
          </div>
          <aside className="hidden w-60 shrink-0 self-center rounded-2xl border border-white/10 bg-black/35 p-5 backdrop-blur lg:block" aria-label="Info judul unggulan">
            <dl className="space-y-4 text-sm">
              <div><dt className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/40">Rating</dt><dd className="mt-1 font-extrabold text-gold">{active.rating ?? "—"}</dd></div>
              <div><dt className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/40">Chapter</dt><dd className="mt-1 font-bold text-white/85">{active.chapterCount ? `${active.chapterCount} chapter` : "Segera hadir"}</dd></div>
              {active.status && <div><dt className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/40">Status</dt><dd className="mt-1 font-bold text-white/85">{active.status}</dd></div>}
              {active.genres?.length ? <div><dt className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/40">Genre</dt><dd className="mt-1.5 flex flex-wrap gap-1.5">{active.genres.slice(0, 4).map((g) => <span key={g} className="rounded-full border border-white/15 px-2 py-0.5 text-xs text-white/75">{g}</span>)}</dd></div> : null}
            </dl>
          </aside>
        </div>

        <div className="mt-8 flex gap-2.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Pilih unggulan">
          {slides.map((slide, index) => (
            <button
              key={slide.id}
              type="button"
              role="tab"
              aria-selected={index === selected}
              aria-label={slide.title}
              onClick={() => setSelected(index)}
              className={`ks-focus relative h-[4.5rem] w-14 shrink-0 overflow-hidden rounded-lg border transition duration-300 sm:h-[4.5rem] sm:w-14 ${
                index === selected
                  ? "border-purple opacity-100 ring-2 ring-purple/60"
                  : "border-white/10 opacity-45 hover:opacity-85"
              }`}
            >
              {slide.cover ? (
                <img src={slide.cover} alt="" className="h-full w-full object-cover" loading="lazy" />
              ) : (
                <span className="flex h-full items-center justify-center bg-elevated px-1 text-center text-[9px] font-bold leading-tight">
                  {slide.title}
                </span>
              )}
            </button>
          ))}
        </div>
      </div></div>
    </section>
  );
}
