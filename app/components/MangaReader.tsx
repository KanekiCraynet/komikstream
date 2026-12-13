import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { setChapterPage, getChapterPage, getChapterRatio } from "~/lib/progress";
import { clampPage, currentPageFromRects, dragSnapPage, keyboardScrollDelta, keyboardScrollEdge, navProgressDecision, nearestSnapPage, progressPercent, pageLandEdge, queuedPageTarget, readerKeysOwnedByFocusedControl, relativePageOffset, snapLeft, wheelOverscrollStep, type WheelOverscrollState } from "~/lib/progress-utils";
import { readerAttemptSource, readerAttemptsExhausted, readerRetryDelay } from "~/lib/reader-retry";
import { chapterLabel, chapterLabelShort, imgProxy, readerSrc } from "~/lib/chapter-label";
import { upsertHistory } from "~/lib/actions/history";

type Mode = "vertical" | "horizontal";

const useIsoLayoutEffect = typeof document !== "undefined" ? useLayoutEffect : useEffect;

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
function ReaderPage({ url, index, chapterId, horizontal, active }: { url: string; index: number; chapterId: string; horizontal: boolean; active: boolean }) {
  // Offscreen horizontal slides leave the tab order and the
  // accessibility tree (inert + aria-hidden); vertical pages are
  // all in flow, so they stay active.
  const hidden = horizontal && !active;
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
      <div data-idx={index} tabIndex={horizontal ? -1 : undefined} inert={hidden} aria-hidden={hidden || undefined} style={horizontal ? { touchAction: "pan-x pan-y" } : undefined} className={`flex ${horizontal ? "" : "aspect-[1/3]"} min-h-60 w-full shrink-0 snap-start snap-always scroll-mt-[129px] flex-col items-center justify-center gap-3 bg-elevated px-6 py-10 text-center outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-purple-soft ${horizontal ? "ks-no-scrollbar h-full min-h-0 overflow-y-auto overscroll-contain" : ""}`}>
        <p className="text-sm font-bold text-muted">Halaman {index + 1} gagal dimuat</p>
        <button type="button" tabIndex={hidden ? -1 : undefined} className="ks-btn-ghost min-h-12 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-purple-soft" onClick={() => { setFailed(false); setLoaded(false); setAttempt(0); setNonce((n) => n + 1); }}>Coba lagi</button>
      </div>
    );
  }
  const src = withRetry(readerAttemptSource(attempt, primary, alternate), nonce + attempt);
  return (
    // tabIndex -1: scrollable slides are sequential-focus stops in
    // some browsers, so Tab walked every page; -1 keeps the slide
    // programmatically focusable without joining the tab order.
    <div ref={wrapRef} data-idx={index} tabIndex={horizontal ? -1 : undefined} inert={hidden} aria-hidden={hidden || undefined} style={horizontal ? { touchAction: "pan-x pan-y" } : undefined} className={`relative w-full shrink-0 snap-start snap-always scroll-mt-[129px] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-purple-soft ${horizontal ? "ks-no-scrollbar h-full min-h-0 overflow-y-auto overscroll-contain" : ""} ${loaded ? "" : horizontal ? "bg-elevated" : "aspect-[1/3] bg-elevated"}`} aria-busy={!loaded}>
      {!loaded && <span className="absolute inset-0 flex animate-pulse items-center justify-center text-xs font-bold uppercase tracking-[0.2em] text-faint">{attempt > 0 ? `Mencoba lagi halaman ${index + 1}…` : `Memuat halaman ${index + 1}…`}</span>}
      <img draggable={false} referrerPolicy="no-referrer" key={`${attempt}-${nonce}`} src={src}
        ref={(img) => { imgRef.current = img; if (img?.complete && img.naturalWidth > 0) setLoaded(true); }}
        // Never gate visibility on onLoad: long-strip pages stream
        // progressively long before the full download fires load.
        alt={`Halaman ${index + 1} ${chapterLabel(chapterId)}`} className="relative block h-auto w-full max-w-full"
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

function useStoredPage(chapterId: string, totalImages: number, initialPage: number | null, authenticated: boolean, meta?: { title?: string | null; chapterLabel?: string; detailHref?: string | null; totalPages?: number }) {
  // Server-known start (authenticated) paints correctly on first
  // render; guest localStorage start applies in the effect below.
  const [page, setPage] = useState(() => clampPage(initialPage, totalImages));
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Last page not yet synced to /api/history (authenticated path only;
  // guest progress is written to localStorage synchronously in goTo).
  const pendingSync = useRef<{ chapterId: string; page: number } | null>(null);
  // ready=false until the stored start page for THIS chapter is
  // applied: the scroll observer and the counter/bar must not sync
  // from the pre-resume scroll position (page 0 / previous chapter)
  // and overwrite stored progress. Derived from the applied key so
  // a chapter change is not-ready on the very first render.
  const appliedKey = `${chapterId}:${initialPage}:${totalImages}:${authenticated}`;
  const [applied, setApplied] = useState<string | null>(null);
  const ready = applied === appliedKey;

  // Best-effort immediate flush; failures are swallowed so a late
  // unmount/navigation never turns into an unhandled rejection.
  const flushPendingSync = useCallback(() => {
    if (syncTimer.current) { clearTimeout(syncTimer.current); syncTimer.current = null; }
    const pending = pendingSync.current;
    pendingSync.current = null;
    if (!pending) return;
    void upsertHistory(pending.chapterId, pending.page).catch(() => {});
  }, []);

  useIsoLayoutEffect(() => {
    // A debounced sync for the previous chapter must land before a
    // page turn here overwrites the single pending slot.
    flushPendingSync();
    const start = clampPage(initialPage ?? getChapterPage(chapterId), totalImages);
    setPage(start);
    setApplied(appliedKey);
    // Record the visit itself: guests who open a chapter and never turn
    // a page still get a /history entry (goTo only fires on page change).
    if (totalImages > 0) setChapterPage(chapterId, start, meta); // mirror local: Continue works logged-in too
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedKey, flushPendingSync]);

  const metaRef = useRef(meta);
  metaRef.current = meta;
  const goTo = useCallback((value: number) => {
    const next = clampPage(value, totalImages);
    setChapterPage(chapterId, next, { ...metaRef.current, ratio: 0 });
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

  return [page, goTo, ready] as const;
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
    () => ({ title: mangaTitle, chapterLabel: chapterLabelText ?? chapterLabel(chapterId), detailHref, totalPages: images.length }),
    [mangaTitle, chapterLabelText, chapterId, detailHref, images.length],
  );
  const [page, goTo, ready] = useStoredPage(chapterId, images.length, initialPage, authenticated, progressMeta);
  // Continuous progress 0..1 incl. intra-page scroll: page-only strip
  // sat still through a whole long-strip page, then jumped.
  const [fraction, setFraction] = useState(0);
  useEffect(() => { setFraction(0); }, [chapterId]);
  const ratioSaveAt = useRef(0);
  const readyRef = useRef(ready);
  readyRef.current = ready;
  const [mode, setModeState] = useState<Mode>("vertical");
  // Restore the reader's preferred mode in a layout effect: the
  // hydration render matches SSR (vertical), then the stored mode
  // applies before paint, so there is no mismatch and no flash.
  useIsoLayoutEffect(() => {
    try {
      const saved = localStorage.getItem(READER_MODE_KEY);
      if (saved === "vertical" || saved === "horizontal") setModeState(saved);
    } catch { /* storage unavailable: keep default */ }
  }, []);
  const [width, setWidthState] = useState<ReaderWidth>("standard");
  useIsoLayoutEffect(() => {
    try {
      const saved = localStorage.getItem(READER_WIDTH_KEY);
      if (READER_WIDTHS.some((w) => w.key === saved)) setWidthState(saved as ReaderWidth);
    } catch { /* storage unavailable: keep default */ }
  }, []);
  const scrollRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef(page);
  // Assigned in render, not an effect: layout effects (resume jump,
  // mode switch) run before passive effects and must see the page
  // applied by useStoredPage in the same pre-paint pass.
  pageRef.current = page;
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
  const navDeadline = useRef(0);
  const lastScrollAt = useRef(0);
  const landedPage = useRef(-1);
  // An open header menu / search dialog owns wheel, drag and keys:
  // the reader behind it must not turn or scroll.
  const overlayOpen = () => Boolean(document.querySelector('details[open], [role="dialog"]'));
  const draggingRef = useRef(false);
  // Chapter navigation reuses this component: every piece of
  // per-chapter scroll/progress state resets, or the new chapter
  // inherits the old resume flag, queued target and landing edge
  // and its stored progress gets overwritten from the old position.
  useEffect(() => {
    resumed.current = false;
    navTarget.current = null;
    navLockUntil.current = 0;
    navDeadline.current = 0;
    landedPage.current = -1;
    widthAnchor.current = null;
  }, [chapterId]);
  const advance = useCallback((direction: 1 | -1) => {
    const next = queuedPageTarget(navTarget.current, pageRef.current, direction, images.length);
    if (next === (navTarget.current ?? pageRef.current)) return;
    navTarget.current = next;
    navLockUntil.current = Date.now() + 700;
    navDeadline.current = Date.now() + 2500;
    goTo(next);
    const root = scrollRef.current;
    const el = root?.querySelector<HTMLElement>(`[data-idx="${next}"]`);
    if (root && el && mode === "horizontal") root.scrollTo({ left: snapLeft(el.offsetLeft, root.offsetLeft), behavior: "smooth" });
    else el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [images.length, mode, goTo]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      // Keys belong to an open header menu / search dialog while it
      // is open (genre grid navigation), not to the reader behind it.
      if (overlayOpen()) return;
      // A focused control owns every reader key: the width select
      // keeps all arrows for choosing, buttons/links/summaries keep
      // Space and their tab place, menu/tab/slider roles keep their
      // arrow pattern. Shortcuts fire only from the reading surface
      // (body or the tabbable scroll container).
      const interactiveAncestor = Boolean(target?.closest(
        '[role="button"], [role="tab"], [role="menuitem"], [role="option"], [role="slider"], [role="spinbutton"], [contenteditable]:not([contenteditable="false"])',
      ));
      if (readerKeysOwnedByFocusedControl(target?.tagName, Boolean(target?.isContentEditable), interactiveAncestor)) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        advance(event.key === "ArrowLeft" ? -1 : 1);
        return;
      }
      // Vertical scroll keys: ArrowUp/Down, PageUp/Down, Space.
      // Native scrolling cannot do this in horizontal mode (body
      // scroll is locked and the slide is not focused), and its
      // arrow step is far too small for long-strip panels.
      const edge = keyboardScrollEdge(event.key);
      const delta = keyboardScrollDelta(event.key, window.innerHeight, event.shiftKey);
      if (delta === null && !edge) return;
      event.preventDefault();
      // Held-key repeats scroll instantly; a smooth animation per
      // repeat would queue up and lag behind the key.
      const behavior = event.repeat ? "auto" as const : "smooth" as const;
      if (mode === "horizontal") {
        const slide = scrollRef.current?.querySelector<HTMLElement>(`[data-idx="${pageRef.current}"]`);
        if (!slide) return;
        if (edge) slide.scrollTo({ top: edge === "bottom" ? slide.scrollHeight : 0, behavior });
        else slide.scrollBy({ top: delta ?? 0, behavior });
      } else if (edge) {
        window.scrollTo({ top: edge === "bottom" ? document.documentElement.scrollHeight : 0, behavior });
      } else {
        window.scrollBy({ top: delta ?? 0, behavior });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [advance, mode]);

  // Deps exclude page on purpose: a page turn inside the settle
  // window must not restart (or cancel) the resume re-anchor.
  useIsoLayoutEffect(() => {
    if (!ready || resumed.current) return;
    const startPage = pageRef.current;
    if ((startPage <= 0 && getChapterRatio(chapterId) <= 0) || !scrollRef.current) { resumed.current = true; return; }
    const root = scrollRef.current;
    const element = root.querySelector<HTMLElement>(`[data-idx="${startPage}"]`);
    if (!element) { resumed.current = true; return; }
    const ratio = getChapterRatio(chapterId);
    const jump = () => {
      if (mode === "horizontal") {
        root.scrollTo({ left: snapLeft(element.offsetLeft, root.offsetLeft) });
        element.scrollTop = ratio * Math.max(0, element.scrollHeight - element.clientHeight);
      } else {
        element.scrollIntoView({ block: "start" });
        if (ratio > 0) window.scrollBy(0, ratio * element.getBoundingClientRect().height);
      }
    };
    jump();
    // Placeholder heights change as earlier pages load; re-anchor once
    // so resume does not drift to a different page (placeholder shift).
    // The observer stays muted until this settles (see below), so it
    // cannot overwrite the resumed page from the pre-jump position.
    const timer = setTimeout(() => { jump(); resumed.current = true; }, 600);
    return () => clearTimeout(timer);
  }, [ready, mode, chapterId]);
  // Switching mode keeps the current page instead of recomputing from
  // the old scroll position.
  const firstMode = useRef(true);
  useIsoLayoutEffect(() => {
    if (firstMode.current) { firstMode.current = false; return; }
    const root = scrollRef.current;
    const el = root?.querySelector<HTMLElement>(`[data-idx="${pageRef.current}"]`);
    if (!root || !el) return;
    if (mode === "horizontal") {
      root.scrollTo({ left: snapLeft(el.offsetLeft, root.offsetLeft) });
      el.scrollTop = 0; // top reset: never inherit a stale slide offset
    } else el.scrollIntoView({ block: "start" });
  }, [mode]);

  // Horizontal is an app-like paged surface: lock page scroll so the
  // only scrollbars are the (hidden) slide/container ones, never dual.
  // The site footer sits in flow behind the fixed reader surface, so
  // it must leave the tab order and accessibility tree too: Tab used
  // to walk its invisible links with no visible focus.
  useEffect(() => {
    if (mode !== "horizontal") return;
    const root = document.documentElement;
    const prevRoot = root.style.overflow;
    const prevBody = document.body.style.overflow;
    const footer = document.querySelector<HTMLElement>("[data-site-footer]");
    if (footer?.contains(document.activeElement)) {
      (document.activeElement as HTMLElement).blur();
    }
    if (footer) footer.inert = true;
    window.scrollTo(0, 0); // slide math assumes header+toolbar on screen
    root.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    return () => {
      root.style.overflow = prevRoot;
      document.body.style.overflow = prevBody;
      if (footer) footer.inert = false;
    };
  }, [mode]);

  // Every page change lands the incoming slide at the edge the
  // reader came from (forward: reset to top, backward: bottom on
  // purpose), however the change happened (tap zone, native swipe
  // settle, drag, keyboard, wheel). The edge is derived from the
  // page change itself: a remembered direction went stale when a
  // swipe followed a button turn and landed the new slide at the
  // wrong edge. Backward landing at the top also made wheel
  // overscroll asymmetric: the momentum tail instantly
  // overscrolled the previous slide again, while forwards it was
  // absorbed scrolling the new slide. Width switch keeps the
  // slide's scroll position; mode switch resets it to the top.
  useIsoLayoutEffect(() => {
    const edge = pageLandEdge(landedPage.current, page);
    landedPage.current = page;
    if (mode !== "horizontal" || !edge) return;
    const el = scrollRef.current?.querySelector<HTMLElement>(`[data-idx="${page}"]`);
    if (!el) return;
    const land = () => { el.scrollTop = edge === "bottom" ? el.scrollHeight : 0; };
    land();
    if (edge !== "bottom") return;
    // The image may still be loading and growing the slide; keep
    // the bottom anchored briefly so the landing does not drift.
    const raf = requestAnimationFrame(land);
    const timer = setTimeout(land, 600);
    return () => { cancelAnimationFrame(raf); clearTimeout(timer); };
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
    let lockTimer: ReturnType<typeof setTimeout> | null = null;
    const recheck = (delay: number) => {
      if (!lockTimer) lockTimer = setTimeout(() => { lockTimer = null; compute(); }, delay);
    };
    const compute = () => {
      raf = 0;
      // Never sync from the pre-resume position: until the stored
      // start page is applied and the resume jump settles, the
      // centre line still sits on page 0 / the previous chapter
      // and would overwrite stored progress.
      if (!readyRef.current || !resumed.current || draggingRef.current) {
        recheck(120);
        return;
      }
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
      // A queued turn already published its target to the counter,
      // bar and storage; do not revert it to the page still passing
      // the centre line while the smooth scroll travels. Once the
      // target is reached, or the scroll settles elsewhere, sync.
      // Exit race: fast jump then leaving scrolls the page back to
      // top during navigation; a large regression that has not
      // settled is not a real re-read, do not persist it.
      if (idx < pageRef.current - 2 && Date.now() - lastScrollAt.current < 350) {
        recheck(200); return;
      }
      const decision = navProgressDecision({
        target: navTarget.current,
        observed: idx,
        now: Date.now(),
        lockUntil: navLockUntil.current,
        deadline: navDeadline.current,
        lastScrollAt: lastScrollAt.current,
      });
      if (decision === "wait") {
        recheck(Math.max(60, Math.min(200, navLockUntil.current - Date.now() + 30)));
        return;
      }
      navTarget.current = null;
      const el = els[idx];
      let ratio = 0;
      if (el && mode === "vertical") {
        const r = el.getBoundingClientRect();
        ratio = relativePageOffset(window.innerHeight / 2, r.top, r.height);
      } else if (el) {
        ratio = el.scrollHeight > el.clientHeight
          ? el.scrollTop / (el.scrollHeight - el.clientHeight) : 0;
      }
      if (images.length) setFraction(Math.min(1, (idx + ratio) / images.length));
      if (idx !== pageRef.current) goTo(idx);
      else if (Date.now() - ratioSaveAt.current > 1000) {
        ratioSaveAt.current = Date.now();
        setChapterPage(chapterId, idx, { ...progressMeta, ratio });
      }
    };
    const onScroll = () => {
      lastScrollAt.current = Date.now();
      if (!raf) raf = requestAnimationFrame(compute);
    };
    const onResize = () => { if (!raf) raf = requestAnimationFrame(compute); };
    const target: Window | HTMLElement = mode === "vertical" ? window : root;
    target.addEventListener("scroll", onScroll, { passive: true });
    if (mode === "horizontal") root.addEventListener("scroll", onScroll, { passive: true, capture: true });
    window.addEventListener("resize", onResize);
    onResize();
    return () => {
      target.removeEventListener("scroll", onScroll);
      root.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", onResize);
      if (raf) cancelAnimationFrame(raf);
      if (lockTimer) clearTimeout(lockTimer);
    };
  }, [mode, goTo, images.length, authenticated, chapterId, progressMeta]);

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

  // Desktop mouse drag: touch keeps native swipe/scroll. Horizontal
  // drags scroll freely (snap off) and snap to the nearest slide on
  // release, with the vertical component scrolling the long-strip
  // slide; vertical-mode drags scroll the window like grabbing the
  // strip. An open genre menu / dialog blocks drag entirely.
  const [dragging, setDragging] = useState(false);
  const suppressClick = useRef(false);
  const dragState = useRef<{ pointerId: number; startX: number; startY: number; startLeft: number; startWindowY: number; slide: HTMLElement | null; startSlideTop: number; moved: boolean; samples: { x: number; t: number }[] } | null>(null);
  const onDragStart = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    if (overlayOpen()) return;
    const root = scrollRef.current;
    if (!root) return;
    const slide = mode === "horizontal" ? root.querySelector<HTMLElement>(`[data-idx="${pageRef.current}"]`) : null;
    // No capture yet: a plain click (retry button, text) must stay
    // a click until the drag threshold below is crossed.
    dragState.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, startLeft: root.scrollLeft, startWindowY: window.scrollY, slide, startSlideTop: slide?.scrollTop ?? 0, moved: false, samples: [{ x: event.clientX, t: event.timeStamp }] };
  };
  const onDragMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragState.current;
    const root = scrollRef.current;
    if (!drag || !root || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    // 8px threshold: below it this is still a click/selection, not
    // a drag; crossing it captures the pointer and kills any text
    // selection the press started.
    if (!drag.moved && Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
    if (!drag.moved) {
      drag.moved = true;
      draggingRef.current = true;
      setDragging(true);
      root.setPointerCapture(event.pointerId);
      window.getSelection()?.removeAllRanges();
    }
    event.preventDefault();
    drag.samples.push({ x: event.clientX, t: event.timeStamp });
    drag.samples = drag.samples.filter((sample) => event.timeStamp - sample.t <= 120);
    if (mode === "horizontal") {
      root.scrollLeft = drag.startLeft - dx;
      if (drag.slide) drag.slide.scrollTop = drag.startSlideTop - dy;
    } else {
      window.scrollTo(0, drag.startWindowY - dy);
    }
  };
  const onDragEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragState.current;
    const root = scrollRef.current;
    dragState.current = null;
    draggingRef.current = false;
    setDragging(false);
    if (!drag?.moved || !root) return;
    suppressClick.current = true; // the release click is not a tap
    if (mode !== "horizontal") return; // vertical drag rests where released
    // Flick velocity from the last ~120ms of pointer travel;
    // scroll velocity is its negation (drag left = next page).
    const first = drag.samples[0];
    const last = drag.samples[drag.samples.length - 1];
    const pointerVelocity = last && first && last.t > first.t ? (last.x - first.x) / (last.t - first.t) : 0;
    const startPage = nearestSnapPage(drag.startLeft, root.clientWidth, images.length);
    const target = dragSnapPage(root.scrollLeft, root.clientWidth, images.length, -pointerVelocity, startPage);
    navTarget.current = target;
    navLockUntil.current = Date.now() + 700;
    navDeadline.current = Date.now() + 2500;
    goTo(target);
    const el = root.querySelector<HTMLElement>(`[data-idx="${target}"]`);
    if (el) root.scrollTo({ left: snapLeft(el.offsetLeft, root.offsetLeft), behavior: "smooth" });
    void event;
  };
  const onDragClickCapture = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!suppressClick.current) return;
    suppressClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  };

  // Wheel in horizontal mode: plain wheel scrolls the current
  // long-strip slide vertically and only turns the page at the
  // slide's edge; Shift+wheel is explicit horizontal intent and
  // turns directly. The listener sits on the whole reader surface,
  // not just the slide row: wheel over the toolbar, page arrows or
  // bottom bar used to miss the slide and bank an overscroll turn
  // instead of scrolling. Scrolling is applied manually (with
  // preventDefault) so a diagonal trackpad delta cannot also drag
  // the snap container sideways. Ctrl/Meta+wheel is pinch-zoom and
  // Alt+wheel is the browser's: never hijack either. Non-passive
  // so page turns and slide scroll can preventDefault.
  const wheelState = useRef<WheelOverscrollState>({ accumulated: 0, lastAt: 0, cooldownUntil: 0 });
  useEffect(() => {
    const root = scrollRef.current;
    const surface = surfaceRef.current;
    if (mode !== "horizontal" || !root || !surface) return;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // Genre menu / search dialog open: wheel belongs to it, the
      // reader behind it neither scrolls nor turns.
      if (overlayOpen()) { event.preventDefault(); return; }
      // Form controls keep their wheel (width select).
      if ((event.target as HTMLElement).closest("select, input, textarea")) return;
      const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? root.clientHeight : 1;
      const delta = (event.shiftKey ? event.deltaY || event.deltaX : event.deltaY) * scale;
      if (Math.abs(delta) < 4) return;
      if (!event.shiftKey) {
        const slide = (event.target as HTMLElement).closest<HTMLElement>("[data-idx]")
          ?? root.querySelector<HTMLElement>(`[data-idx="${pageRef.current}"]`);
        if (slide) {
          const canScroll = delta > 0
            ? slide.scrollTop + slide.clientHeight < slide.scrollHeight - 1
            : slide.scrollTop > 0;
          if (canScroll) {
            event.preventDefault();
            slide.scrollTop += delta;
            // Banked overscroll from an earlier edge touch must not
            // carry into the next edge.
            wheelState.current = { ...wheelState.current, accumulated: 0 };
            return;
          }
        }
      }
      event.preventDefault();
      const { turn, state } = wheelOverscrollStep(wheelState.current, delta, Date.now());
      wheelState.current = state;
      if (turn) advance(turn);
    };
    surface.addEventListener("wheel", onWheel, { passive: false });
    return () => surface.removeEventListener("wheel", onWheel);
  }, [mode, advance]);

  // Horizontal geometry is exact by construction, not dvh arithmetic:
  // the surface is fixed between the site header (h-16 + 1px border = 65px)
  // and the viewport bottom, padded for the fixed bottom bar
  // (h-16 + 1px border + safe-area); toolbar is h-16 shrink-0 and the
  // slide row flex-1 min-h-0, so toolbar->slide and slide->bottom-bar
  // gaps are 0 at every viewport. Root padding/footer below the
  // reader can no longer offset the surface. (The old
  // calc(100dvh - 12rem) ignored the three 1px chrome borders.)
  const wrapper = mode === "vertical" ? `group flex select-none flex-col ${dragging ? "cursor-grabbing" : "cursor-grab"}` : `ks-no-scrollbar flex h-full w-full items-start overflow-x-auto overflow-y-hidden overscroll-contain select-none ${dragging ? "cursor-grabbing snap-none" : "cursor-grab snap-x snap-mandatory"}`;

  return (
    <div ref={surfaceRef} className={mode === "horizontal" ? "fixed inset-x-0 bottom-0 top-[65px] z-30 flex flex-col overflow-hidden bg-black pb-[calc(65px+env(safe-area-inset-bottom,0px))]" : "min-h-[calc(100dvh-4rem)] overflow-x-clip bg-black pb-[calc(5.5rem+env(safe-area-inset-bottom))]"}>
      {/* Fixed single-row toolbar: grid never wraps, title truncates,
          controls keep their size at every viewport. Page turning is
          swipe/tap-zone/keyboard only; the counter lives only in the
          bottom bar. No duplicate controls. */}
      <div className={`${mode === "horizontal" ? "relative shrink-0" : "sticky top-[65px]"} z-40 h-16 border-b border-white/[0.08] bg-ink/95 backdrop-blur-xl`}>
        {/* Segmented + select shrink on narrow phones so the three
            columns never overlap: at 320px the old fixed sizes left
            the title column negative and controls spilled over it. */}
        <div className="relative z-10 mx-auto grid h-full max-w-3xl grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-1.5 px-2 min-[400px]:gap-2 sm:px-4" >
          <Link to={detailHref ?? "/manga"} className="ks-focus flex min-h-12 w-full min-w-0 items-center gap-1.5 justify-self-stretch rounded-xl px-1.5 transition hover:bg-white/10">
            <span aria-hidden="true" className="shrink-0 text-faint">←</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold text-white">{mangaTitle ?? "Katalog"}</span>
              <span className="block truncate text-xs font-semibold capitalize text-faint">{chapterLabelText ?? chapterLabel(chapterId)}</span>
            </span>
          </Link>
          <div className="flex shrink-0 gap-0.5 rounded-full border border-white/10 bg-white/[0.04] p-0.5" role="group" aria-label="Mode baca">
            {([["vertical","Vertikal"],["horizontal","Horizontal"]] as const).map(([value,label]) => (
              <button key={value} type="button" aria-label={`Mode baca ${label}`} aria-pressed={mode===value} onClick={(e) => { setMode(value); if (e.detail > 0) e.currentTarget.blur(); }} className={`ks-focus h-12 shrink-0 rounded-full px-2 text-micro font-bold transition min-[400px]:px-3 min-[400px]:text-xs sm:px-3.5 ${mode === value ? "bg-purple text-white" : "text-muted hover:bg-white/10 hover:text-white"}`}>
                {label}
              </button>
            ))}
          </div>
          <select aria-label="Lebar reader" value={width} onChange={(e) => setWidth(e.target.value as ReaderWidth)} className="ks-focus h-12 w-20 shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-1.5 text-micro font-bold text-white min-[400px]:w-24 min-[400px]:px-2 min-[400px]:text-xs sm:w-28">
            {READER_WIDTHS.map((w) => <option key={w.key} value={w.key} className="bg-ink">{w.label}</option>)}
          </select>
        </div>
        {images.length > 0 && (
          <div className="absolute inset-x-0 bottom-0 mx-auto h-0.5 w-full max-w-3xl bg-white/10" role="progressbar" aria-valuemin={1} aria-valuemax={images.length} aria-valuenow={ready ? page + 1 : undefined} aria-valuetext={ready ? `Halaman ${page + 1} dari ${images.length} (${progressPercent(page, images.length)}%)` : undefined} aria-busy={!ready} aria-label="Kemajuan membaca">
            <div className={`h-full bg-purple transition-[width] duration-300 ${ready ? "" : "animate-pulse"}`} style={{ width: ready ? `${Math.max(((page + 1) / images.length) * 100, fraction * 100)}%` : "12%" }} />
          </div>
        )}
      </div>

      {images.length ? (
        <div className={`relative mx-auto w-full max-w-3xl ${mode === "horizontal" ? "flex min-h-0 flex-1" : ""}`} style={widthStyle}>
        {/* Tabbable reading surface: reader arrow shortcuts live here
            (and on body), never on a focused control. */}
        <div ref={scrollRef} tabIndex={0} role="region" aria-label="Area baca chapter" className={`${wrapper} outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-purple-soft`} onPointerDown={onDragStart} onPointerMove={onDragMove} onPointerUp={onDragEnd} onPointerCancel={onDragEnd} onClickCapture={onDragClickCapture}>
          {mode === "vertical" && (
            // The region box is chapter-tall, so its inset ring sits
            // offscreen while reading; this sticky bar under the
            // toolbar is the visible focus indicator. -mb cancels
            // its height so showing it never shifts the pages.
            <div aria-hidden="true" className="pointer-events-none sticky top-[129px] z-10 -mb-0.5 hidden h-0.5 bg-purple-soft group-focus-visible:block" />
          )}
          {images.map((url, index) => (
            <ReaderPage key={index} url={url} index={index} chapterId={chapterId} horizontal={mode === "horizontal"} active={index === page} />
          ))}
        </div>
        {mode !== "vertical" && images.length > 1 && (
          <>
            <button type="button" aria-label="Halaman sebelumnya" disabled={!ready || page === 0} onClick={(e) => { advance(-1); if (e.detail > 0) e.currentTarget.blur(); }} className={`ks-focus absolute left-2 top-1/2 ${width === "full" ? "" : width === "wide" ? "min-[1200px]:-left-16" : "lg:-left-16"} z-10 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/55 text-2xl leading-none text-white backdrop-blur transition hover:bg-black/75 disabled:cursor-not-allowed disabled:border-white/10 disabled:bg-black/45 disabled:text-white/35 disabled:backdrop-blur-none disabled:hover:bg-black/45`}><span aria-hidden="true">‹</span></button>
            <button type="button" aria-label="Halaman berikutnya" disabled={!ready || page >= images.length - 1} onClick={(e) => { advance(1); if (e.detail > 0) e.currentTarget.blur(); }} className={`ks-focus absolute right-2 top-1/2 ${width === "full" ? "" : width === "wide" ? "min-[1200px]:-right-16" : "lg:-right-16"} z-10 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/55 text-2xl leading-none text-white backdrop-blur transition hover:bg-black/75 disabled:cursor-not-allowed disabled:border-white/10 disabled:bg-black/45 disabled:text-white/35 disabled:backdrop-blur-none disabled:hover:bg-black/45`}><span aria-hidden="true">›</span></button>
          </>
        )}
        </div>
      ) : (
        <div className="mx-auto max-w-xl overflow-y-auto px-4 py-24 text-center"><p className="ks-eyebrow">Ups</p><p className="mt-3 text-2xl font-extrabold tracking-tight">Chapter belum bisa dimuat</p><p className="mt-2 text-sm leading-6 text-faint">Gambar chapter ini belum tersimpan dan sumbernya sedang tidak terjangkau. Coba muat ulang, atau pilih chapter lain dari halaman manga.</p><div className="mt-8 flex flex-wrap justify-center gap-3"><a href={`/${chapterId}?retry=1`} className="ks-focus ks-btn-primary">Coba lagi</a>{detailHref && <Link to={detailHref} className="ks-focus ks-btn-ghost">Kembali ke detail</Link>}<Link to="/manga" className="ks-focus ks-btn-ghost">Katalog</Link></div></div>
      )}
      {(images.length > 0 || prevChapter || nextChapter || detailHref) && (
        <nav aria-label="Navigasi chapter" className="ks-safe-b fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-black/92 backdrop-blur-xl">
          <div className="mx-auto grid h-16 max-w-3xl grid-cols-[1fr_5.5rem_1fr] items-center gap-1 px-2 sm:gap-2 sm:px-6">
            {prevChapter ? (
              <Link to={`/${prevChapter}`} aria-label={`Chapter sebelumnya, ${chapterLabel(prevChapter)}`} className="ks-focus inline-flex min-h-12 w-full items-center justify-center gap-1 rounded-full border border-white/10 px-3 text-sm font-bold text-muted transition hover:bg-white/10 hover:text-white">‹ <span className="hidden min-[400px]:inline">Sebelumnya</span><span>{chapterLabelShort(prevChapter)}</span></Link>
            ) : <span aria-hidden="true" className="min-h-12 w-full" />}
            <span aria-live="polite" aria-atomic="true" className="w-[5.5rem] shrink-0 text-center text-xs font-bold tabular-nums text-muted"><span className="sr-only">Halaman </span>{images.length ? (ready ? `${page + 1} / ${images.length}` : `– / ${images.length}`) : "0 / 0"}</span>
            {nextChapter ? (
              <Link to={`/${nextChapter}`} aria-label={`Chapter berikutnya, ${chapterLabel(nextChapter)}`} className="ks-focus inline-flex min-h-12 w-full items-center justify-center gap-1 rounded-full border border-purple bg-purple px-3 text-sm font-bold text-white transition hover:bg-purple-hover"><span className="hidden min-[400px]:inline">Berikutnya</span><span>{chapterLabelShort(nextChapter)}</span> ›</Link>
            ) : detailHref ? (
              <Link to={detailHref} className="ks-focus inline-flex min-h-12 w-full items-center justify-center rounded-full border border-white/10 px-3 text-sm font-bold text-muted transition hover:bg-white/10 hover:text-white">Kembali ke detail</Link>
            ) : <span aria-hidden="true" className="min-h-12 w-full" />}
          </div>
        </nav>
      )}
    </div>
  );
}
