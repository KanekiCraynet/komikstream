import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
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
 *  thumbnail selector strip (tablist, roving tabindex). Auto-advances
 *  with a visible pause/play control; pauses on hover, focus-within,
 *  touch, hidden tab, and prefers-reduced-motion (until the user
 *  explicitly presses play). Transient pauses are tracked separately
 *  so leaving with the mouse never cancels a focus pause, etc. */
export default function HeroCarousel({ slides }: { slides: HeroSlide[] }) {
  const [selected, setSelected] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [explicitPlay, setExplicitPlay] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [hover, setHover] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const [touch, setTouch] = useState(false);
  const [hidden, setHidden] = useState(false);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const tabId = (i: number) => `hero-${uid}-tab-${i}`;
  const panelId = `hero-${uid}-panel`;

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => { setReducedMotion(mq.matches); if (mq.matches) setExplicitPlay(false); };
    sync();
    mq.addEventListener("change", sync);
    const onVisibility = () => setHidden(document.hidden);
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      mq.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // Button reflects user intent (not transient hover/focus, which would
  // flip its label while the pointer is on it).
  const autoplayOn = playing && !(reducedMotion && !explicitPlay);
  const paused = !autoplayOn || hover || focusWithin || touch || hidden;

  useEffect(() => {
    if (paused || slides.length < 2) return;
    const timer = setInterval(
      () => setSelected((value) => (value + 1) % slides.length),
      6000,
    );
    return () => clearInterval(timer);
  }, [paused, slides.length, selected]);

  if (!slides.length) return null;
  const selectedIndex = selected % slides.length;
  const active = slides[selectedIndex];

  const toggleAutoplay = () => {
    if (autoplayOn) { setPlaying(false); setExplicitPlay(false); }
    else { setPlaying(true); setExplicitPlay(true); }
  };
  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = slides.length - 1;
    const next = event.key === "ArrowRight" ? (index + 1) % slides.length
      : event.key === "ArrowLeft" ? (index + last) % slides.length
      : event.key === "Home" ? 0
      : event.key === "End" ? last
      : null;
    if (next === null) return;
    event.preventDefault();
    setSelected(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <section
      className="relative isolate overflow-hidden"
      aria-label="Komik unggulan"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocusWithin(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setFocusWithin(false);
      }}
      onTouchStart={() => setTouch(true)}
      onTouchEnd={() => setTouch(false)}
      onTouchCancel={() => setTouch(false)}
    >
      {active.cover && (
        <img referrerPolicy="no-referrer"
          key={active.id}
          src={active.cover}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 -z-10 h-full w-full scale-110 object-cover object-[center_20%] opacity-45 blur-2xl"
        />
      )}
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-ink via-ink/75 to-ink/25" />
      <div className="absolute inset-x-0 bottom-0 -z-10 h-32 bg-gradient-to-t from-ink to-transparent" />

      <div className="ks-container pb-6 pt-5 sm:pb-8 sm:pt-14"><div>
        <div key={active.id} role="tabpanel" id={panelId} aria-labelledby={tabId(selectedIndex)} className="ks-fade-up flex items-end gap-3.5 sm:gap-8 lg:gap-10">
          <Link
            to={active.detailHref}
            className="ks-focus group block w-[5.5rem] shrink-0 overflow-hidden rounded-lg border border-border min-[400px]:w-24 sm:w-40 md:w-52"
            aria-label={`Lihat detail ${active.title}`}
          >
            {active.cover ? (
              <img referrerPolicy="no-referrer"
                src={active.cover}
                alt={`${active.title} cover`}
                className="aspect-[3/4] w-full bg-white/[0.07] object-cover transition duration-500 group-hover:scale-[1.04]"
                loading="eager"
              />
            ) : (
              <div className="flex aspect-[3/4] flex-col items-center justify-center gap-2 bg-elevated" aria-hidden="true"><span className="font-display text-4xl font-extrabold text-purple-soft">{active.title.split(/\s+/).slice(0,2).map(w=>w[0]?.toUpperCase()).join("")}</span></div>
            )}
          </Link>

          <div className="min-w-0 flex-1 pb-1">
            <p className="ks-eyebrow">Unggulan minggu ini</p>
            <h1 className="mt-2 line-clamp-3 min-h-[2.24em] font-display text-2xl font-extrabold leading-[1.12] tracking-tight min-[400px]:text-3xl sm:line-clamp-2 sm:min-h-[2.24em] sm:text-5xl">
              {active.title}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-meta sm:mt-4 sm:text-sm text-muted">
              {active.rating && (
                <span className="inline-flex items-center gap-1.5 font-bold text-gold">
                  <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 5.9 6.5.95-4.7 4.58 1.11 6.47L12 17.4l-5.81 3-1.11-6.47L.38 9.35l6.5-.95z" /></svg>
                  {active.rating}
                </span>
              )}
              {active.chapterLabel && <span>{active.chapterLabel} terbaru</span>}
{active.status && <span>{active.status}</span>}
            </div>
            <p className="mt-2.5 line-clamp-2 min-h-12 max-w-3xl text-sm leading-6 sm:line-clamp-3 text-faint sm:mt-4 sm:min-h-[4.5rem] sm:text-base sm:leading-7">
              {active.synopsis || "Sinopsis belum tersedia untuk judul ini."}
            </p>
            {!!active.genres?.length && (
              <div className="mt-4 flex min-h-7 flex-wrap gap-1.5">
                {active.genres.slice(0, 4).map((g) => (
                  <span key={g} className="rounded-full border border-white/10 bg-black/30 px-2.5 py-1 text-xs font-semibold text-muted">{g}</span>
                ))}
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-2.5 sm:mt-6 sm:gap-3">
              {active.chapterCount ? (
                <Link to={active.href} className="ks-focus ks-btn-primary">
                  <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>
                  Baca chapter terbaru
                </Link>
              ) : (
                <Link to={active.detailHref} className="ks-focus ks-btn-primary">
                  Lihat detail
                </Link>
              )}
            </div>
          </div>
        </div>

        <div className="mt-5 flex items-center gap-2 sm:mt-8">
        {slides.length > 1 && (
          <button type="button" onClick={toggleAutoplay}
            aria-label={autoplayOn ? "Jeda putar otomatis unggulan" : "Putar otomatis unggulan"}
            className="ks-focus flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white transition hover:border-purple/70 hover:bg-purple">
            {autoplayOn
              ? <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /></svg>
              : <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>}
          </button>
        )}
        <div className="ks-no-scrollbar -mx-3 flex min-w-0 flex-1 gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:gap-2.5 sm:px-0 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Pilih unggulan">
          {slides.map((slide, index) => (
            <button
              key={slide.id}
              ref={(el) => { tabRefs.current[index] = el; }}
              type="button"
              role="tab"
              id={tabId(index)}
              aria-controls={panelId}
              aria-selected={index === selectedIndex}
              aria-label={slide.title}
              tabIndex={index === selectedIndex ? 0 : -1}
              onClick={() => setSelected(index)}
              onKeyDown={(event) => onTabKeyDown(event, index)}
              className={`ks-focus relative h-16 w-12 shrink-0 sm:h-[4.5rem] sm:w-14 overflow-hidden rounded-lg border transition duration-300 sm:h-[4.5rem] sm:w-14 ${
                index === selectedIndex
                  ? "border-purple opacity-100 ring-2 ring-purple"
                  : "border-white/30 opacity-90 hover:opacity-100"
              }`}
            >
              {slide.cover ? (
                <img referrerPolicy="no-referrer" src={slide.cover} alt="" className="h-full w-full bg-white/[0.07] object-cover" loading="eager" />
              ) : (
                <span className="flex h-full items-center justify-center bg-elevated px-1 text-center text-micro font-bold leading-tight">
                  {slide.title}
                </span>
              )}
            </button>
          ))}
        </div>
        </div>
      </div></div>
    </section>
  );
}
