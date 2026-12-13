export type PageRect = { top: number; bottom: number };

/** Current page while scrolling: the page containing the viewport
 *  centre line. Works for long-strip pages far taller than the
 *  viewport, where IntersectionObserver ratio/centre-band checks
 *  miss transitions. Falls back to the nearest page edge. */
export function currentPageFromRects(rects: PageRect[], centreY: number): number {
  if (!rects.length) return 0;
  for (let i = 0; i < rects.length; i++) {
    if (centreY >= rects[i].top && centreY < rects[i].bottom) return i;
  }
  if (centreY < rects[0].top) return 0;
  let best = rects.length - 1;
  let bestDist = Infinity;
  rects.forEach((r, i) => {
    const dist = centreY < r.top ? r.top - centreY : centreY - r.bottom;
    if (dist < bestDist) { bestDist = dist; best = i; }
  });
  return best;
}

export function clampPage(
  stored: number | undefined | null,
  totalImages: number,
): number {
  if (totalImages < 1) return 0;
  return Math.min(Math.max(stored ?? 0, 0), totalImages - 1);
}

/** Exact horizontal snap target: slide offsetLeft is relative to the
 *  nearest positioned ancestor (the reader wrapper), not the scroll
 *  container, so subtract the container's own offsetLeft. Using the
 *  raw slide offset overshoots by the container's inset (centred
 *  max-width wrapper, root padding) and snap-mandatory then fights
 *  the programmatic scroll, leaving a visible gap/offset. */
export function snapLeft(slideOffsetLeft: number, containerOffsetLeft: number): number {
  return Math.max(0, slideOffsetLeft - containerOffsetLeft);
}

/** Rapid keyboard/button presses queue from the in-flight target,
 *  not the last settled page, so no press is dropped while a smooth
 *  scroll is still travelling. */
export function queuedPageTarget(
  inFlightTarget: number | null,
  currentPage: number,
  direction: 1 | -1,
  totalImages: number,
): number {
  return clampPage((inFlightTarget ?? currentPage) + direction, totalImages);
}

/** Nearest slide after a desktop mouse-drag ends. */
export function nearestSnapPage(scrollLeft: number, pageWidth: number, totalImages: number): number {
  if (pageWidth <= 0) return 0;
  return clampPage(Math.round(scrollLeft / pageWidth), totalImages);
}

/** Drag release target: a fast flick (scroll velocity, px/ms;
 *  positive = towards later pages) turns one page from where the
 *  drag started even if it travelled less than half a slide, while
 *  a slow drag rests on the nearest slide. A flick that already
 *  carried past the next slide keeps the further landing. */
export const FLICK_VELOCITY = 0.45;
export function dragSnapPage(
  scrollLeft: number,
  pageWidth: number,
  totalImages: number,
  scrollVelocity: number,
  startPage: number,
): number {
  const nearest = nearestSnapPage(scrollLeft, pageWidth, totalImages);
  if (Math.abs(scrollVelocity) < FLICK_VELOCITY) return nearest;
  const flicked = clampPage(startPage + Math.sign(scrollVelocity), totalImages);
  return scrollVelocity > 0 ? Math.max(nearest, flicked) : Math.min(nearest, flicked);
}

/** Next index in a 2-column genre menu grid for an arrow/Home/End
 *  key, clamped at the edges (no wrap: wrapping in a grid loses
 *  the reader's place). Returns -1 for keys the menu ignores. */
export function genreMenuIndex(current: number, key: string, count: number, columns = 2): number {
  if (count < 1) return -1;
  switch (key) {
    case "ArrowRight": return Math.min(count - 1, current + 1);
    case "ArrowLeft": return Math.max(0, current - 1);
    case "ArrowDown": return Math.min(count - 1, current + columns);
    case "ArrowUp": return Math.max(0, current - columns);
    case "Home": return 0;
    case "End": return count - 1;
    default: return -1;
  }
}

/** Relative position inside the current page (0..1), preserved
 *  across reader-width changes so resizing does not lose the panel
 *  being read. */
export function relativePageOffset(anchor: number, pageStart: number, pageSize: number): number {
  if (pageSize <= 0) return 0;
  return Math.min(1, Math.max(0, (anchor - pageStart) / pageSize));
}

/** Vertical scroll distance for a reader keyboard key, or null when
 *  the key is not a vertical-scroll key. Arrows step ~40% of the
 *  viewport (a long-strip panel is taller than the screen, so a
 *  native 40px arrow crawl is useless); Page/Space step ~90% with
 *  overlap so the reader keeps their place. Shift+Space reverses,
 *  matching native page scrolling. */
export function keyboardScrollDelta(key: string, viewportHeight: number, shiftKey = false): number | null {
  const step = Math.max(80, Math.round(viewportHeight * 0.4));
  const page = Math.max(160, Math.round(viewportHeight * 0.9));
  switch (key) {
    case "ArrowDown": return step;
    case "ArrowUp": return -step;
    case "PageDown": return page;
    case "PageUp": return -page;
    case " ": return shiftKey ? -page : page;
    default: return null;
  }
}

/** Where an incoming horizontal slide lands, derived from the actual
 *  page change (never a remembered direction, which went stale after
 *  a native swipe): forward turns reset to the top, backward turns
 *  land at the bottom on purpose so reading continues from the edge
 *  you came from. No page change (mode/width switch) lands nowhere:
 *  the slide keeps its scroll position. */
export function pageLandEdge(previousPage: number, nextPage: number): "top" | "bottom" | null {
  if (nextPage > previousPage) return "top";
  if (nextPage < previousPage) return "bottom";
  return null;
}

/** Home/End jump to the slide's (or window's) edge; the body scroll
 *  lock in horizontal mode makes the native keys dead otherwise. */
export function keyboardScrollEdge(key: string): "top" | "bottom" | null {
  if (key === "Home") return "top";
  if (key === "End") return "bottom";
  return null;
}

/** Reader shortcuts (arrows, Page keys, Home/End, Space) must never
 *  hijack a focused control: a select keeps its arrows for choosing,
 *  a button/link/summary keeps Space/Enter and its place in the tab
 *  order, menu/tab/slider roles keep their arrow pattern. Shortcuts
 *  only fire from the reading surface itself (body or the tabbable
 *  scroll container, neither of which is interactive). */
export function readerKeysOwnedByFocusedControl(
  tagName: string | undefined,
  isContentEditable: boolean,
  interactiveAncestor: boolean,
): boolean {
  return isContentEditable || interactiveAncestor
    || /^(A|BUTTON|SELECT|INPUT|TEXTAREA|SUMMARY)$/.test(tagName ?? "");
}

/** Progress sync while a queued page turn is still travelling: the
 *  counter/bar/stored page already show the target, so the scroll
 *  observer must not revert them to the page still passing the
 *  centre line. Wait out the lock, then keep waiting while scroll
 *  events are still arriving (smooth scroll in flight) up to a
 *  deadline; after that the scroll was interrupted or settled
 *  elsewhere and observed reality wins. */
export type NavProgressDecision = "wait" | "accept-target" | "sync-observed";
export function navProgressDecision(args: {
  target: number | null;
  observed: number;
  now: number;
  lockUntil: number;
  deadline: number;
  lastScrollAt: number;
}): NavProgressDecision {
  if (args.target === null) return "sync-observed";
  if (args.observed === args.target) return "accept-target";
  if (args.now < args.lockUntil) return "wait";
  if (args.now < args.deadline && args.now - args.lastScrollAt < 180) return "wait";
  return "sync-observed";
}

/** Wheel overscroll page-turn state. Trackpads emit a momentum tail
 *  of small deltas after the finger lifts; turning on the first
 *  delta at a slide edge lets that tail turn further pages (and
 *  backwards was worse: the previous slide landed at its top edge,
 *  so the tail immediately overscrolled again, while forwards the
 *  tail was absorbed scrolling the new slide). Symmetric fix:
 *  accumulate overscroll until a threshold, then turn once and
 *  swallow every overscroll delta for the same cooldown in both
 *  directions. A direction flip or a pause restarts accumulation,
 *  so deliberate slow scrolling to the edge never banks a turn. */
export interface WheelOverscrollState {
  accumulated: number;
  lastAt: number;
  cooldownUntil: number;
}
export const WHEEL_OVERSCROLL_THRESHOLD = 60;
export const WHEEL_OVERSCROLL_COOLDOWN_MS = 700;
export const WHEEL_OVERSCROLL_IDLE_MS = 250;
export function wheelOverscrollStep(
  state: WheelOverscrollState,
  delta: number,
  now: number,
): { turn: 1 | -1 | 0; state: WheelOverscrollState } {
  if (now < state.cooldownUntil) {
    return { turn: 0, state: { accumulated: 0, lastAt: now, cooldownUntil: state.cooldownUntil } };
  }
  const stale = now - state.lastAt > WHEEL_OVERSCROLL_IDLE_MS;
  const flipped = state.accumulated !== 0 && Math.sign(delta) !== Math.sign(state.accumulated);
  const accumulated = stale || flipped ? delta : state.accumulated + delta;
  if (Math.abs(accumulated) >= WHEEL_OVERSCROLL_THRESHOLD) {
    return {
      turn: accumulated > 0 ? 1 : -1,
      state: { accumulated: 0, lastAt: now, cooldownUntil: now + WHEEL_OVERSCROLL_COOLDOWN_MS },
    };
  }
  return { turn: 0, state: { accumulated, lastAt: now, cooldownUntil: state.cooldownUntil } };
}

/** Reading progress as a whole percent, or null when the total is
 *  unknown (pre-totalPages guest entries, auth rows whose chapter
 *  images were never fetched): callers must show the page alone
 *  rather than invent a percent. Page is 0-based, so the last page
 *  reads 100% and a stored page past a shrunk total clamps there. */
export function progressPercent(page: number, totalPages: number | undefined | null): number | null {
  if (!totalPages || !Number.isFinite(totalPages) || totalPages < 1) return null;
  if (!Number.isFinite(page)) return null;
  const clamped = Math.min(Math.max(page, 0), totalPages - 1);
  return Math.round(((clamped + 1) / totalPages) * 100);
}
