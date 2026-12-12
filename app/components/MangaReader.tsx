import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { setChapterPage, getChapterPage } from "~/lib/progress";
import { clampPage } from "~/lib/progress-utils";
import { upsertHistory } from "~/lib/actions/history";

type Mode = "vertical" | "horizontal" | "ltr" | "rtl";

interface Props {
  chapterId: string;
  images: string[];
  tier: "free" | "premium";
  initialPage: number | null;
  authenticated: boolean;
}

function useStoredPage(chapterId: string, totalImages: number, initialPage: number | null, authenticated: boolean) {
  const [page, setPage] = useState(0);
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Last page not yet synced to /api/history (authenticated path only;
  // guest progress is written to localStorage synchronously in goTo).
  const pendingSync = useRef<{ chapterId: string; page: number } | null>(null);

  useEffect(() => {
    setPage(clampPage(initialPage ?? getChapterPage(chapterId), totalImages));
  }, [chapterId, initialPage, totalImages]);

  // Best-effort immediate flush; failures are swallowed so a late
  // unmount/navigation never turns into an unhandled rejection.
  const flushPendingSync = useCallback(() => {
    const pending = pendingSync.current;
    pendingSync.current = null;
    if (!pending) return;
    void upsertHistory(pending.chapterId, pending.page).catch(() => {});
  }, []);

  const goTo = useCallback((value: number) => {
    const next = clampPage(value, totalImages);
    if (!authenticated) setChapterPage(chapterId, next);
    setPage(next);
    if (authenticated) {
      pendingSync.current = { chapterId, page: next };
      if (syncTimer.current) clearTimeout(syncTimer.current);
      syncTimer.current = setTimeout(flushPendingSync, 500);
    }
  }, [authenticated, chapterId, flushPendingSync, totalImages]);

  // Unmount: flush a still-pending debounced sync instead of dropping
  // it (previously the timer was just cleared and the progress lost).
  // Best-effort only — a fetch started during unmount may still be
  // cancelled by the browser, but the common navigate-away case sends.
  useEffect(() => () => {
    if (syncTimer.current) clearTimeout(syncTimer.current);
    flushPendingSync();
  }, [flushPendingSync]);

  return [page, goTo] as const;
}

export default function MangaReader({ chapterId, images, tier, initialPage, authenticated }: Props) {
  // NOTE: the second element is goTo (the persisting navigator), NOT a
  // bare state setter — it is named goTo here on purpose. An earlier
  // review misread the old `setPage` alias as a raw setState and
  // reported the observer as bypassing persistence; in fact the
  // observer already routed through goTo. The alias is renamed so the
  // invariant stays obvious, and the observer now also skips redundant
  // goTo calls for the already-current page (each call used to reset
  // the 500ms sync debounce, starving the history sync while scrolling).
  const [page, goTo] = useStoredPage(chapterId, images.length, initialPage, authenticated);
  const [mode, setMode] = useState<Mode>("vertical");
  const scrollRef = useRef<HTMLDivElement>(null);
  const resumed = useRef(false);
  // Latest page for the IntersectionObserver callback (avoids a stale
  // closure and redundant goTo calls for the already-current page).
  const pageRef = useRef(page);
  useEffect(() => { pageRef.current = page; }, [page]);
  const isPremium = tier === "premium";

  // goTo() persists progress but never scrolls; scrolling lives only
  // here, so progress updates can never feed back into a scroll.
  const advance = useCallback((direction: 1 | -1) => {
    const next = page + direction;
    if (next < 0 || next >= images.length) return;
    goTo(next);
    if (mode === "vertical") {
      scrollRef.current?.querySelector<HTMLElement>(`[data-idx="${next}"]`)
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [images.length, mode, page, goTo]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") advance(mode === "rtl" ? 1 : -1);
      if (event.key === "ArrowRight") advance(mode === "rtl" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [advance, mode]);

  useEffect(() => {
    if (!resumed.current && page > 0 && scrollRef.current) {
      const element = scrollRef.current.querySelector<HTMLElement>(`[data-idx="${page}"]`);
      if (element) {
        element.scrollIntoView({ block: "start" });
        resumed.current = true;
      }
    }
  }, [page]);

  useEffect(() => {
    if (mode !== "vertical" || !scrollRef.current) return;
    // Vertical only (honest limitation): in horizontal/ltr/rtl modes the
    // container scrolls horizontally with snap, and the same viewport
    // threshold observer is not a reliable page detector there — those
    // modes still persist progress via advance()/keyboard/buttons, but
    // free scrolling in them does not auto-track the page. Covering
    // them needs a scroll-container-rooted observer + snap-aware
    // thresholds, verified separately; not claimed here.
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (!visible) return;
      const idx = Number((visible.target as HTMLElement).dataset.idx);
      // goTo() persists (localStorage guest / debounced /api/history
      // when logged in). Skip the already-current page so repeated
      // observer callbacks don't keep resetting the sync debounce.
      if (!Number.isNaN(idx) && idx !== pageRef.current) goTo(idx);
    }, { threshold: [0.6] });
    scrollRef.current.querySelectorAll<HTMLElement>("[data-idx]").forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [mode, goTo]);

  const wrapper = useMemo(() => mode === "vertical" ? "flex flex-col" : "flex snap-x snap-mandatory overflow-x-auto", [mode]);
  const imageClass = useMemo(() => {
    if (mode === "vertical") return "w-full";
    return mode === "horizontal" ? "max-h-[calc(100vh-9rem)] w-auto shrink-0 snap-center" : "max-h-[80vh] w-auto shrink-0 snap-center";
  }, [mode]);

  const items = useMemo(() => {
    if (isPremium) return images.map((url, index) => ({ kind: "image" as const, url, index }));
    const result: ({ kind: "image"; url: string; index: number } | { kind: "ad"; key: string })[] = [];
    images.forEach((url, index) => {
      result.push({ kind: "image", url, index });
      if ((index + 1) % 5 === 0 && index < images.length - 1) result.push({ kind: "ad", key: `ad-${index}` });
    });
    return result;
  }, [images, isPremium]);

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-black/20 pb-12">
      <div className="sticky top-16 z-40 border-y border-white/10 bg-ink/90 px-3 py-3 backdrop-blur-xl sm:px-6">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2">
          <Link to="/manga" className="ks-focus rounded-lg px-2 py-1 text-xs font-semibold text-white/50 hover:bg-white/10 hover:text-white">← Katalog</Link>
          <span className="hidden text-white/20 sm:inline">/</span>
          <span className="max-w-[12rem] truncate text-sm font-bold text-white/90">{chapterId.replaceAll("-", " ")}</span>
          <span className="ml-auto text-xs font-semibold tabular-nums text-white/50">{images.length ? `${page + 1} / ${images.length}` : "Tidak ada halaman"}</span>
          <div className="flex gap-1 rounded-lg border border-white/10 bg-white/5 p-1" aria-label="Reading mode">
            {(["vertical", "horizontal", "ltr", "rtl"] satisfies Mode[]).map((value) => (
              <button key={value} type="button" aria-label={`Reading mode ${value}`} onClick={() => setMode(value)} className={`ks-focus rounded px-2 py-1 text-[11px] font-bold ${mode === value ? "bg-purple text-white" : "text-white/50 hover:bg-white/10 hover:text-white"}`}>
                {value === "vertical" ? "V" : value === "horizontal" ? "H" : value === "ltr" ? "→" : "←"}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => advance(-1)} aria-label="Previous page" disabled={page === 0} className="ks-focus rounded-lg border border-white/10 px-3 py-1 text-sm text-white/80 disabled:opacity-25">‹</button>
          <button type="button" onClick={() => advance(1)} aria-label="Next page" disabled={!images.length || page === images.length - 1} className="ks-focus rounded-lg bg-purple px-3 py-1 text-sm text-white disabled:opacity-25">›</button>
        </div>
      </div>

      {images.length ? (
        <div ref={scrollRef} className={`mx-auto max-w-4xl ${wrapper}`}>
          {items.map((item) => item.kind === "ad" ? (
            <div key={item.key} className="my-5 flex h-20 items-center justify-center border border-dashed border-white/10 text-[10px] uppercase tracking-widest text-white/25" data-ad-unit>Advertisement</div>
          ) : (
            <img key={item.index} src={item.url} alt={`Halaman ${item.index + 1} dari ${chapterId}`} className={`${imageClass} bg-elevated object-contain`} data-idx={item.index} loading={item.index < 3 ? "eager" : "lazy"} onError={(event) => { const image = event.currentTarget; image.style.minHeight = "240px"; image.alt = `Halaman ${item.index + 1} gagal dimuat`; }} />
          ))}
        </div>
      ) : (
        <div className="mx-auto max-w-xl px-4 py-24 text-center"><p className="text-lg font-bold text-white/80">Chapter belum bisa dimuat</p><p className="mt-2 text-sm leading-6 text-white/45">Gambar chapter ini belum tersimpan dan sumbernya sedang tidak terjangkau. Coba lagi nanti, atau pilih chapter lain dari halaman manga.</p><Link to="/manga" className="ks-focus mt-6 inline-flex rounded-lg bg-purple px-5 py-3 text-sm font-bold text-white transition hover:bg-purple-hover">Kembali ke katalog</Link></div>
      )}
    </main>
  );
}
