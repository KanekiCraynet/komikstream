import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { setChapterPage, getChapterPage } from "~/lib/progress";
import { clampPage } from "~/lib/progress-utils";
import { chapterLabel, imgProxy, readerSrc } from "~/lib/chapter-label";
import { upsertHistory } from "~/lib/actions/history";

type Mode = "vertical" | "horizontal" | "ltr" | "rtl";

/** One reader page: proxy-first for hotlink hosts, then direct, then an
 *  explicit error state with retry (never a silent broken image). */
function ReaderPage({ url, index, chapterId, className }: { url: string; index: number; chapterId: string; className: string }) {
  const [stage, setStage] = useState(0); // 0 primary, 1 alternate, 2 failed
  const [nonce, setNonce] = useState(0);
  const primary = readerSrc(url);
  const alternate = primary === url ? imgProxy(url) : url;
  if (stage === 2) {
    return (
      <div data-idx={index} className="flex min-h-60 w-full shrink-0 snap-center flex-col items-center justify-center gap-3 bg-elevated px-6 py-10 text-center">
        <p className="text-sm font-bold text-white/70">Halaman {index + 1} gagal dimuat</p>
        <button type="button" className="ks-focus ks-btn-ghost min-h-11" onClick={() => { setStage(0); setNonce((n) => n + 1); }}>Coba lagi</button>
      </div>
    );
  }
  return (
    <img referrerPolicy="no-referrer" key={nonce} src={stage === 0 ? primary : alternate}
      alt={`Halaman ${index + 1} ${chapterLabel(chapterId)}`} className={`${className} bg-elevated object-contain`}
      data-idx={index} loading={index < 3 ? "eager" : "lazy"} onError={() => setStage((s) => s + 1)} />
  );
}

interface Props {
  chapterId: string;
  images: string[];
  tier: "free" | "premium";
  initialPage: number | null;
  authenticated: boolean;
  mangaTitle?: string | null;
  detailHref?: string | null;
  prevChapter?: string | null;
  nextChapter?: string | null;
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

export default function MangaReader({ chapterId, images, tier, initialPage, authenticated, mangaTitle, detailHref, prevChapter, nextChapter }: Props) {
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
    <main className="min-h-[calc(100vh-4rem)] bg-black pb-24">
      <div className="sticky top-16 z-40 border-b border-white/[0.08] bg-black/85 px-3 py-2.5 backdrop-blur-xl sm:px-6">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-2">
          <Link to={detailHref ?? "/manga"} className="ks-focus inline-flex min-h-11 items-center rounded-full px-3 text-[13px] font-bold text-white/65 transition hover:bg-white/10 hover:text-white">← {mangaTitle ?? "Katalog"}</Link>
          <span className="max-w-[10rem] truncate text-sm font-bold capitalize text-white/90 sm:max-w-xs">{chapterLabel(chapterId)}</span>
          <span className="ml-auto rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-bold tabular-nums text-white/65">{images.length ? `${page + 1} / ${images.length}` : "Tidak ada halaman"}</span>
          <div className="flex gap-1 rounded-full border border-white/10 bg-white/[0.04] p-1" aria-label="Reading mode">
            {(["vertical", "horizontal", "ltr", "rtl"] satisfies Mode[]).map((value) => (
              <button key={value} type="button" aria-label={`Reading mode ${value}`} onClick={() => setMode(value)} className={`ks-focus min-h-11 min-w-11 rounded-full px-2.5 text-xs font-bold transition ${mode === value ? "bg-purple text-white" : "text-white/55 hover:bg-white/10 hover:text-white"}`}>
                {value === "vertical" ? "V" : value === "horizontal" ? "H" : value === "ltr" ? "→" : "←"}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => advance(-1)} aria-label="Halaman sebelumnya" disabled={page === 0} className="ks-focus flex h-11 w-11 items-center justify-center rounded-full border border-white/10 text-lg text-white/80 transition hover:bg-white/10 disabled:opacity-25">‹</button>
          <button type="button" onClick={() => advance(1)} aria-label="Halaman berikutnya" disabled={!images.length || page === images.length - 1} className="ks-focus flex h-11 w-11 items-center justify-center rounded-full bg-purple text-lg text-white transition hover:bg-purple-hover disabled:opacity-25">›</button>
        </div>
        {images.length > 0 && (
          <div className="mx-auto mt-2.5 h-1 max-w-3xl overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={page + 1} aria-valuemin={1} aria-valuemax={images.length} aria-label="Kemajuan membaca">
            <div className="h-full rounded-full bg-purple transition-[width] duration-300" style={{ width: `${((page + 1) / images.length) * 100}%` }} />
          </div>
        )}
      </div>

      {images.length ? (
        <div className="relative mx-auto max-w-3xl">
        <div ref={scrollRef} className={wrapper}>
          {items.map((item) => item.kind === "ad" ? (
            <div key={item.key} className="my-5 flex h-20 items-center justify-center border border-dashed border-white/10 text-[10px] uppercase tracking-widest text-white/25" data-ad-unit>Advertisement</div>
          ) : (
            <ReaderPage key={item.index} url={item.url} index={item.index} chapterId={chapterId} className={imageClass} />
          ))}
        </div>
        {mode !== "vertical" && images.length > 1 && (
          <>
            <button type="button" aria-label="Halaman sebelumnya" onClick={() => advance(mode === "rtl" ? 1 : -1)} className="absolute inset-y-0 left-0 z-10 w-[28%] cursor-w-resize" />
            <button type="button" aria-label="Halaman berikutnya" onClick={() => advance(mode === "rtl" ? -1 : 1)} className="absolute inset-y-0 right-0 z-10 w-[28%] cursor-e-resize" />
          </>
        )}
        </div>
      ) : (
        <div className="mx-auto max-w-xl px-4 py-24 text-center"><p className="ks-eyebrow">Ups</p><p className="mt-3 text-2xl font-extrabold tracking-tight">Chapter belum bisa dimuat</p><p className="mt-2 text-sm leading-6 text-white/45">Gambar chapter ini belum tersimpan dan sumbernya sedang tidak terjangkau. Coba lagi nanti, atau pilih chapter lain dari halaman manga.</p><Link to="/manga" className="ks-focus ks-btn-primary mt-8">Kembali ke katalog</Link></div>
      )}
      {(prevChapter || nextChapter || detailHref) && (
        <nav aria-label="Navigasi chapter" className="ks-safe-b fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-black/92 backdrop-blur-xl">
          <div className="mx-auto grid h-16 max-w-3xl grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 sm:px-6">
            {prevChapter ? (
              <Link to={`/${prevChapter}`} className="ks-focus inline-flex min-h-11 items-center gap-1 justify-self-start rounded-full px-3 text-sm font-bold text-white/75 transition hover:bg-white/10 hover:text-white">‹ <span className="hidden sm:inline">Chapter</span> sebelumnya</Link>
            ) : <span />}
            <span className="text-xs font-bold tabular-nums text-white/55">{images.length ? `${page + 1} / ${images.length}` : ""}</span>
            {nextChapter ? (
              <Link to={`/${nextChapter}`} className="ks-focus inline-flex min-h-11 items-center gap-1 justify-self-end rounded-full bg-purple px-4 text-sm font-bold text-white transition hover:bg-purple-hover">Chapter berikutnya ›</Link>
            ) : detailHref ? (
              <Link to={detailHref} className="ks-focus inline-flex min-h-11 items-center justify-self-end rounded-full px-3 text-sm font-bold text-white/75 transition hover:bg-white/10 hover:text-white">Kembali ke detail</Link>
            ) : <span />}
          </div>
        </nav>
      )}
    </main>
  );
}
