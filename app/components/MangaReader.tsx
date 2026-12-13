import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { setChapterPage, getChapterPage } from "~/lib/progress";
import { clampPage, currentPageFromRects, nearestSnapPage, queuedPageTarget, relativePageOffset, snapLeft } from "~/lib/progress-utils";
import { readerAttemptSource, readerAttemptsExhausted, readerRetryDelay } from "~/lib/reader-retry";
import { chapterLabel, chapterLabelShort, imgProxy, readerSrc } from "~/lib/chapter-label";
import { upsertHistory } from "~/lib/actions/history";

type Mode = "vertical" | "horizontal";

const READER_MODE_KEY = "kuromanga:reader-mode";
const READER_WIDTH_KEY = "kuromanga:reader-width";
export const READER_WIDTHS = [
  { key: "narrow", label: "Sempit", px: 640 },
  { key: "standard", label: "Standar", px: 768 },
  { key: "wide", label: "Lebar", px: 1024 },
  { key: "full", label: "Penuh", px: 0 },
] as const;
type ReaderWidth = (typeof READER_WIDTHS)[number]["key"];

/** Cache-bust only our own proxy URL on retry; signed source URLs are
 *  left byte-for-byte intact. */
function withRetry(src: string, nonce: number) {
  if (!nonce || !src.startsWith("/api/img")) return src;
  return `${src}${src.includes("?") ? "&" : "?"}_retry=${nonce}`;
}

/** One reader page: alternate primary/alternate sources with
 *  exponential backoff (6 attempts), a stall watchdog, offline-aware
 *  pausing, then an explicit error state with manual retry. */
function ReaderPage({ url, index, chapterId, horizontal }: { url: string; index: number; chapterId: string; horizontal: boolean }) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [nearViewport, setNearViewport] = useState(index === 0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attemptRef = useRef(0);
  attemptRef.current = attempt;
  const primary = readerSrc(url);
  const alternate = primary === url ? imgProxy(url) : url;
  // Only page 1 competes at high priority: eager long-strip pages
  // starved page 1 of bandwidth and it never finished first.
  const eager = index === 0;

  // New chapter/url reusing this slot starts clean.
  useEffect(() => {
    setAttempt(0); setFailed(false); setLoaded(false);
  }, [url]);

  const scheduleRetry = useCallback(() => {
    if (retryTimer.current) return; // one pending retry at a time
    const current = attemptRef.current;
    if (readerAttemptsExhausted(current)) { setFailed(true); return; }
    const next = current + 1;
    retryTimer.current = setTimeout(() => {
      retryTimer.current = null;
      setLoaded(false);
      setAttempt(next);
    }, readerRetryDelay(next));
  }, []);

  useEffect(() => () => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
  }, []);

  // Back online: a failed/pending page retries immediately instead of
  // waiting out backoff or staying on the error card.
  useEffect(() => {
    const onOnline = () => {
      if (loaded) return;
      if (retryTimer.current) { clearTimeout(retryTimer.current); retryTimer.current = null; }
      setFailed(false); setLoaded(false); setNonce((n) => n + 1);
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [loaded]);

  // Watchdog arming: only once near the viewport, so lazy pages below
  // the fold are not cycled through attempts before scrolling.
  useEffect(() => {
    if (nearViewport || !wrapRef.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setNearViewport(true);
    }, { rootMargin: "1000px 0px" });
    observer.observe(wrapRef.current);
    return () => observer.disconnect();
  }, [nearViewport]);

  // A hanging attempt fires neither load nor error. After 15s near the
  // viewport, re-check for a missed load event, else retry (backoff).
  useEffect(() => {
    if (loaded || failed || !nearViewport) return;
    const timer = setTimeout(() => {
      const img = imgRef.current;
      if (img?.complete && img.naturalWidth > 0) setLoaded(true);
      else scheduleRetry();
    }, 15000);
    return () => clearTimeout(timer);
  }, [loaded, failed, nearViewport, attempt, nonce, scheduleRetry]);

  if (failed) {
    return (
      <div data-idx={index} className={`flex min-h-60 w-full shrink-0 snap-start snap-always flex-col items-center justify-center gap-3 bg-elevated px-6 py-10 text-center ${horizontal ? "ks-no-scrollbar h-full min-h-0 overflow-y-auto overscroll-contain" : ""}`}>
        <p className="text-sm font-bold text-muted">Halaman {index + 1} gagal dimuat</p>
        <button type="button" className="ks-focus ks-btn-ghost min-h-12" onClick={() => { setFailed(false); setLoaded(false); setAttempt(0); setNonce((n) => n + 1); }}>Coba lagi</button>
      </div>
    );
  }
  const src = withRetry(readerAttemptSource(attempt, primary, alternate), nonce + attempt);
  return (
    <div ref={wrapRef} data-idx={index} className={`relative w-full shrink-0 snap-start snap-always ${horizontal ? "ks-no-scrollbar h-full min-h-0 overflow-y-auto overscroll-contain" : ""} ${loaded ? "" : horizontal ? "bg-elevated" : "aspect-[3/4] bg-elevated"}`} aria-busy={!loaded}>
      {!loaded && <span className="absolute inset-0 flex animate-pulse items-center justify-center text-xs font-bold uppercase tracking-[0.2em] text-faint">{attempt > 0 ? `Mencoba lagi halaman ${index + 1}…` : `Memuat halaman ${index + 1}…`}</span>}
      <img draggable={false} referrerPolicy="no-referrer" key={`${attempt}-${nonce}`} src={src}
        ref={(img) => { imgRef.current = img; if (img?.complete && img.naturalWidth > 0) setLoaded(true); }}
        // Never gate visibility on onLoad: long-strip pages stream
        // progressively long before the full download fires load.
        alt={`Halaman ${index + 1} ${chapterLabel(chapterId)}`} className={`relative block h-auto w-full ${horizontal ? "min-h-full object-contain object-top" : ""}`}
        loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : "low"} decoding="async"
        onLoad={(e) => { if (e.currentTarget.naturalWidth > 0) setLoaded(true); else scheduleRetry(); }}
        onError={() => { if (!loaded) scheduleRetry(); }} />
    </div>
  );
}

interface Props {
  chapterId: string;
  chapterLabelText?: string;
  images: string[];
  tier: "free" | "premium";
  initialPage: number | null;
  authenticated: boolean;
  mangaTitle?: string | null;
  detailHref?: string | null;
  prevChapter?: string | null;
  nextChapter?: string | null;
}

function useStoredPage(chapterId: string, totalImages: number, initialPage: number | null, authenticated: boolean, meta?: { title?: string | null; chapterLabel?: string; detailHref?: string | null }) {
  const [page, setPage] = useState(0);
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Last page not yet synced to /api/history (authenticated path only;
  // guest progress is written to localStorage synchronously in goTo).
  const pendingSync = useRef<{ chapterId: string; page: number } | null>(null);

  useEffect(() => {
    const start = clampPage(initialPage ?? getChapterPage(chapterId), totalImages);
    setPage(start);
    // Record the visit itself: guests who open a chapter and never turn
    // a page still get a /history entry (goTo only fires on page change).
    if (!authenticated && totalImages > 0) setChapterPage(chapterId, start, meta);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterId, initialPage, totalImages, authenticated]);

  // Best-effort immediate flush; failures are swallowed so a late
  // unmount/navigation never turns into an unhandled rejection.
  const flushPendingSync = useCallback(() => {
    const pending = pendingSync.current;
    pendingSync.current = null;
    if (!pending) return;
    void upsertHistory(pending.chapterId, pending.page).catch(() => {});
  }, []);

  const metaRef = useRef(meta);
  metaRef.current = meta;
  const goTo = useCallback((value: number) => {
    const next = clampPage(value, totalImages);
    if (!authenticated) setChapterPage(chapterId, next, metaRef.current);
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
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === "hidden") flushPendingSync(); };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flushPendingSync);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flushPendingSync);
    };
  }, [flushPendingSync]);

  return [page, goTo] as const;
}

export default function MangaReader({ chapterId, chapterLabelText, images, tier, initialPage, authenticated, mangaTitle, detailHref, prevChapter, nextChapter }: Props) {
  // NOTE: the second element is goTo (the persisting navigator), NOT a
  // bare state setter — it is named goTo here on purpose. An earlier
  // review misread the old `setPage` alias as a raw setState and
  // reported the observer as bypassing persistence; in fact the
  // observer already routed through goTo. The alias is renamed so the
  // invariant stays obvious, and the observer now also skips redundant
  // goTo calls for the already-current page (each call used to reset
  // the 500ms sync debounce, starving the history sync while scrolling).
  const progressMeta = useMemo(
    () => ({ title: mangaTitle, chapterLabel: chapterLabelText ?? chapterLabel(chapterId), detailHref }),
    [mangaTitle, chapterLabelText, chapterId, detailHref],
  );
  const [page, goTo] = useStoredPage(chapterId, images.length, initialPage, authenticated, progressMeta);
  const [mode, setModeState] = useState<Mode>("vertical");
  // Restore the reader's preferred mode after hydration (SSR/first
  // paint stays vertical), and persist every explicit switch.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(READER_MODE_KEY);
      if (saved === "vertical" || saved === "horizontal") setModeState(saved);
    } catch { /* storage unavailable: keep default */ }
  }, []);
  const [width, setWidthState] = useState<ReaderWidth>("standard");
  useEffect(() => {
    try {
      const saved = localStorage.getItem(READER_WIDTH_KEY);
      if (READER_WIDTHS.some((w) => w.key === saved)) setWidthState(saved as ReaderWidth);
    } catch { /* storage unavailable: keep default */ }
  }, []);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef(page);
  useEffect(() => { pageRef.current = page; }, [page]);
  // Relative anchor inside the current page, captured before a width
  // change and restored after reflow (see effect below).
  const widthAnchor = useRef<{ page: number; ratio: number; slideRatio: number } | null>(null);
  const setWidth = useCallback((value: ReaderWidth) => {
    const root = scrollRef.current;
    const el = root?.querySelector<HTMLElement>(`[data-idx="${pageRef.current}"]`);
    if (root && el) {
      const rect = el.getBoundingClientRect();
      widthAnchor.current = {
        page: pageRef.current,
        ratio: relativePageOffset(window.innerHeight / 2, rect.top, rect.height),
        slideRatio: el.scrollHeight > el.clientHeight ? el.scrollTop / (el.scrollHeight - el.clientHeight) : 0,
      };
    }
    setWidthState(value);
    try { localStorage.setItem(READER_WIDTH_KEY, value); } catch { /* ignore */ }
  }, []);
  const widthPx = READER_WIDTHS.find((w) => w.key === width)?.px ?? 768;
  const widthStyle = { maxWidth: widthPx || ("none" as const) };
  const setMode = useCallback((value: Mode) => {
    setModeState(value);
    try { localStorage.setItem(READER_MODE_KEY, value); } catch { /* ignore */ }
  }, []);
  const resumed = useRef(false);
  void tier; // premium tier reserved; no ads configured, so no ad slots rendered

  // goTo() persists progress but never scrolls; scrolling lives only
  // here, so progress updates can never feed back into a scroll.
  // Keyboard queue: rapid presses advance from the in-flight target
  // instead of the last settled page, and the scroll observer is
  // muted until the queued scroll settles so intermediate pages
  // passing the centre line cannot cancel the queue.
  const navTarget = useRef<number | null>(null);
  const navLockUntil = useRef(0);
  const advance = useCallback((direction: 1 | -1) => {
    const next = queuedPageTarget(navTarget.current, pageRef.current, direction, images.length);
    if (next === (navTarget.current ?? pageRef.current)) return;
    navTarget.current = next;
    navLockUntil.current = Date.now() + 700;
    goTo(next);
    const root = scrollRef.current;
    const el = root?.querySelector<HTMLElement>(`[data-idx="${next}"]`);
    if (root && el && mode === "horizontal") root.scrollTo({ left: snapLeft(el.offsetLeft, root.offsetLeft), behavior: "smooth" });
    else el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [images.length, mode, goTo]);
  useEffect(() => {
    if (navTarget.current === page) {
      const timer = setTimeout(() => { navTarget.current = null; }, 750);
      return () => clearTimeout(timer);
    }
  }, [page]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName))) return;
      event.preventDefault();
      advance(event.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [advance]);

  useEffect(() => {
    if (resumed.current || page <= 0 || !scrollRef.current) return;
    const root = scrollRef.current;
    const element = root.querySelector<HTMLElement>(`[data-idx="${page}"]`);
    if (!element) return;
    const jump = () => {
      if (mode === "horizontal") root.scrollTo({ left: snapLeft(element.offsetLeft, root.offsetLeft) });
      else element.scrollIntoView({ block: "start" });
    };
    jump();
    // Placeholder heights change as earlier pages load; re-anchor once
    // so resume does not drift to a different page (placeholder shift).
    const timer = setTimeout(() => { jump(); resumed.current = true; }, 600);
    return () => clearTimeout(timer);
  }, [page, mode]);
  // Switching mode keeps the current page instead of recomputing from
  // the old scroll position.
  const firstMode = useRef(true);
  useEffect(() => {
    if (firstMode.current) { firstMode.current = false; return; }
    const root = scrollRef.current;
    const el = root?.querySelector<HTMLElement>(`[data-idx="${pageRef.current}"]`);
    if (!root || !el) return;
    if (mode === "horizontal") root.scrollTo({ left: snapLeft(el.offsetLeft, root.offsetLeft) });
    else el.scrollIntoView({ block: "start" });
  }, [mode]);

  // Horizontal is an app-like paged surface: lock page scroll so the
  // only scrollbars are the (hidden) slide/container ones, never dual.
  useEffect(() => {
    if (mode !== "horizontal") return;
    const root = document.documentElement;
    const prevRoot = root.style.overflow;
    const prevBody = document.body.style.overflow;
    window.scrollTo(0, 0); // slide math assumes header+toolbar on screen
    root.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    return () => { root.style.overflow = prevRoot; document.body.style.overflow = prevBody; };
  }, [mode]);

  // Every page change starts the incoming slide at its top, however
  // the change happened (tap zone, swipe settle, keyboard, resume).
  useEffect(() => {
    if (mode !== "horizontal") return;
    const el = scrollRef.current?.querySelector<HTMLElement>(`[data-idx="${page}"]`);
    if (el) el.scrollTop = 0;
  }, [page, mode]);

  // History page follows free scrolling in both modes. Vertical:
  // page containing the viewport centre line (long-strip pages are
  // taller than the viewport, so ratio observers miss transitions).
  // Horizontal: page containing the scroll container centre.
  // rAF-throttled; goTo persists (guest localStorage / auth debounce).
  useEffect(() => {
    const root = scrollRef.current;
    if (!root || !images.length) return;
    let raf = 0;
    const compute = () => {
      raf = 0;
      if (Date.now() < navLockUntil.current) return;
      const els = root.querySelectorAll<HTMLElement>("[data-idx]");
      if (!els.length) return;
      let idx: number;
      if (mode === "vertical") {
        const rects = [...els].map((el) => {
          const r = el.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom };
        });
        idx = currentPageFromRects(rects, window.innerHeight / 2);
      } else {
        const centre = root.scrollLeft + root.clientWidth / 2;
        const rects = [...els].map((el) => { const left = snapLeft(el.offsetLeft, root.offsetLeft); return { top: left, bottom: left + el.offsetWidth }; });
        idx = currentPageFromRects(rects, centre);
      }
      if (idx !== pageRef.current) goTo(idx);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(compute); };
    const target: Window | HTMLElement = mode === "vertical" ? window : root;
    target.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    onScroll();
    return () => {
      target.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [mode, goTo, images.length]);

  // Width change: restore the captured relative position inside the
  // current page after reflow, in both modes.
  const firstWidth = useRef(true);
  useEffect(() => {
    if (firstWidth.current) { firstWidth.current = false; return; }
    const anchor = widthAnchor.current;
    widthAnchor.current = null;
    const root = scrollRef.current;
    if (!anchor || !root) return;
    const raf = requestAnimationFrame(() => {
      const el = root.querySelector<HTMLElement>(`[data-idx="${anchor.page}"]`);
      if (!el) return;
      if (mode === "horizontal") {
        root.scrollTo({ left: snapLeft(el.offsetLeft, root.offsetLeft) });
        el.scrollTop = anchor.slideRatio * Math.max(0, el.scrollHeight - el.clientHeight);
      } else {
        const rect = el.getBoundingClientRect();
        window.scrollBy(0, rect.top + anchor.ratio * rect.height - window.innerHeight / 2);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [width, mode]);

  // Desktop mouse drag on the horizontal surface: touch keeps native
  // swipe; mouse drags scroll freely (snap off) and snap to the
  // nearest slide on release.
  const [dragging, setDragging] = useState(false);
  const dragState = useRef<{ pointerId: number; startX: number; startLeft: number; moved: boolean } | null>(null);
  const onDragStart = (event: React.PointerEvent<HTMLDivElement>) => {
    if (mode !== "horizontal" || event.pointerType !== "mouse" || event.button !== 0) return;
    const root = scrollRef.current;
    if (!root) return;
    dragState.current = { pointerId: event.pointerId, startX: event.clientX, startLeft: root.scrollLeft, moved: false };
    root.setPointerCapture(event.pointerId);
  };
  const onDragMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragState.current;
    const root = scrollRef.current;
    if (!drag || !root || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) < 4) return;
    drag.moved = true;
    setDragging(true);
    root.scrollLeft = drag.startLeft - dx;
  };
  const onDragEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragState.current;
    const root = scrollRef.current;
    dragState.current = null;
    setDragging(false);
    if (!drag?.moved || !root) return;
    const target = nearestSnapPage(root.scrollLeft, root.clientWidth, images.length);
    navTarget.current = target;
    navLockUntil.current = Date.now() + 700;
    goTo(target);
    const el = root.querySelector<HTMLElement>(`[data-idx="${target}"]`);
    if (el) root.scrollTo({ left: snapLeft(el.offsetLeft, root.offsetLeft), behavior: "smooth" });
    void event;
  };

  // Horizontal geometry is exact by construction, not dvh arithmetic:
  // main is fixed between the site header (h-16 + 1px border = 65px)
  // and the viewport bottom, padded for the fixed bottom bar
  // (h-16 + 1px border + safe-area); toolbar is h-16 shrink-0 and the
  // slide row flex-1 min-h-0, so toolbar->slide and slide->bottom-bar
  // gaps are 0 at every viewport. Root padding/footer below the
  // reader can no longer offset the surface. (The old
  // calc(100dvh - 12rem) ignored the three 1px chrome borders.)
  const wrapper = mode === "vertical" ? "flex flex-col" : `ks-no-scrollbar flex h-full w-full overflow-x-auto overflow-y-hidden overscroll-contain ${dragging ? "cursor-grabbing snap-none select-none" : "cursor-grab snap-x snap-mandatory"}`;

  return (
    <main className={mode === "horizontal" ? "fixed inset-x-0 bottom-0 top-[65px] z-30 flex flex-col overflow-hidden bg-black pb-[calc(65px+env(safe-area-inset-bottom,0px))]" : "min-h-[calc(100dvh-4rem)] overflow-x-clip bg-black pb-[calc(5.5rem+env(safe-area-inset-bottom))]"}>
      {/* Fixed single-row toolbar: grid never wraps, title truncates,
          controls keep their size at every viewport. Page turning is
          swipe/tap-zone/keyboard only; the counter lives only in the
          bottom bar. No duplicate controls. */}
      <div className={`${mode === "horizontal" ? "relative shrink-0" : "sticky top-[65px]"} z-40 h-16 border-b border-white/[0.08] bg-ink/95 backdrop-blur-xl`}>
        <div className="mx-auto grid h-full max-w-3xl grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 px-2 sm:px-4" style={widthStyle}>
          <Link to={detailHref ?? "/manga"} className="ks-focus flex min-h-12 w-full min-w-0 items-center gap-1.5 justify-self-stretch rounded-xl px-1.5 transition hover:bg-white/10">
            <span aria-hidden="true" className="shrink-0 text-faint">←</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold text-white">{mangaTitle ?? "Katalog"}</span>
              <span className="block truncate text-xs font-semibold capitalize text-faint">{chapterLabelText ?? chapterLabel(chapterId)}</span>
            </span>
          </Link>
          <div className="flex shrink-0 gap-0.5 rounded-full border border-white/10 bg-white/[0.04] p-0.5" role="group" aria-label="Mode baca">
            {([["vertical","Vertikal"],["horizontal","Horizontal"]] as const).map(([value,label]) => (
              <button key={value} type="button" aria-label={`Mode baca ${label}`} aria-pressed={mode===value} onClick={() => setMode(value)} className={`ks-focus h-12 shrink-0 rounded-full px-2.5 text-xs font-bold transition sm:px-3.5 ${mode === value ? "bg-purple text-white" : "text-muted hover:bg-white/10 hover:text-white"}`}>
                {label}
              </button>
            ))}
          </div>
          <select aria-label="Lebar reader" value={width} onChange={(e) => setWidth(e.target.value as ReaderWidth)} className="ks-focus h-12 w-24 shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-2 text-xs font-bold text-white sm:w-28">
            {READER_WIDTHS.map((w) => <option key={w.key} value={w.key} className="bg-ink">{w.label}</option>)}
          </select>
        </div>
        {images.length > 0 && (
          <div style={widthStyle} className="absolute inset-x-0 bottom-0 mx-auto h-0.5 w-full max-w-3xl bg-white/10" role="progressbar" aria-valuenow={page + 1} aria-valuemin={1} aria-valuemax={images.length} aria-label="Kemajuan membaca">
            <div className="h-full bg-purple transition-[width] duration-300" style={{ width: `${((page + 1) / images.length) * 100}%` }} />
          </div>
        )}
      </div>

      {images.length ? (
        <div className={`relative mx-auto w-full max-w-3xl ${mode === "horizontal" ? "flex min-h-0 flex-1" : ""}`} style={widthStyle}>
        <div ref={scrollRef} className={wrapper} onPointerDown={onDragStart} onPointerMove={onDragMove} onPointerUp={onDragEnd} onPointerCancel={onDragEnd}>
          {images.map((url, index) => (
            <ReaderPage key={index} url={url} index={index} chapterId={chapterId} horizontal={mode === "horizontal"} />
          ))}
        </div>
        {mode !== "vertical" && images.length > 1 && (
          <>
            <button type="button" aria-label="Halaman sebelumnya" disabled={page === 0} onClick={() => advance(-1)} className="ks-focus absolute left-2 top-1/2 z-10 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/55 text-2xl leading-none text-white backdrop-blur transition hover:bg-black/75 disabled:cursor-not-allowed disabled:border-white/25 disabled:bg-black/70 disabled:text-white/60 disabled:opacity-100 disabled:hover:bg-black/70"><span aria-hidden="true">‹</span></button>
            <button type="button" aria-label="Halaman berikutnya" disabled={page >= images.length - 1} onClick={() => advance(1)} className="ks-focus absolute right-2 top-1/2 z-10 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/55 text-2xl leading-none text-white backdrop-blur transition hover:bg-black/75 disabled:cursor-not-allowed disabled:border-white/25 disabled:bg-black/70 disabled:text-white/60 disabled:opacity-100 disabled:hover:bg-black/70"><span aria-hidden="true">›</span></button>
          </>
        )}
        </div>
      ) : (
        <div className="mx-auto max-w-xl overflow-y-auto px-4 py-24 text-center"><p className="ks-eyebrow">Ups</p><p className="mt-3 text-2xl font-extrabold tracking-tight">Chapter belum bisa dimuat</p><p className="mt-2 text-sm leading-6 text-faint">Gambar chapter ini belum tersimpan dan sumbernya sedang tidak terjangkau. Coba muat ulang, atau pilih chapter lain dari halaman manga.</p><div className="mt-8 flex flex-wrap justify-center gap-3"><a href={`/${chapterId}?retry=1`} className="ks-focus ks-btn-primary">Coba lagi</a>{detailHref && <Link to={detailHref} className="ks-focus ks-btn-ghost">Kembali ke detail</Link>}<Link to="/manga" className="ks-focus ks-btn-ghost">Katalog</Link></div></div>
      )}
      {(images.length > 0 || prevChapter || nextChapter || detailHref) && (
        <nav aria-label="Navigasi chapter" className="ks-safe-b fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-black/92 backdrop-blur-xl">
          <div style={widthStyle} className="mx-auto grid h-16 max-w-3xl grid-cols-[1fr_5.5rem_1fr] items-center gap-1 px-2 sm:gap-2 sm:px-6">
            {prevChapter ? (
              <Link to={`/${prevChapter}`} aria-label={`Chapter sebelumnya, ${chapterLabel(prevChapter)}`} className="ks-focus inline-flex min-h-12 w-full items-center justify-center gap-1 rounded-full border border-white/10 px-3 text-sm font-bold text-muted transition hover:bg-white/10 hover:text-white">‹ <span className="hidden min-[400px]:inline">Sebelumnya</span><span>{chapterLabelShort(prevChapter)}</span></Link>
            ) : <span aria-hidden="true" className="min-h-12 w-full" />}
            <span aria-live="polite" className="w-[5.5rem] shrink-0 text-center text-xs font-bold tabular-nums text-muted">{images.length ? `${page + 1} / ${images.length}` : "0 / 0"}</span>
            {nextChapter ? (
              <Link to={`/${nextChapter}`} aria-label={`Chapter berikutnya, ${chapterLabel(nextChapter)}`} className="ks-focus inline-flex min-h-12 w-full items-center justify-center gap-1 rounded-full border border-purple bg-purple px-3 text-sm font-bold text-white transition hover:bg-purple-hover"><span className="hidden min-[400px]:inline">Berikutnya</span><span>{chapterLabelShort(nextChapter)}</span> ›</Link>
            ) : detailHref ? (
              <Link to={detailHref} className="ks-focus inline-flex min-h-12 w-full items-center justify-center rounded-full border border-white/10 px-3 text-sm font-bold text-muted transition hover:bg-white/10 hover:text-white">Kembali ke detail</Link>
            ) : <span aria-hidden="true" className="min-h-12 w-full" />}
          </div>
        </nav>
      )}
    </main>
  );
}
