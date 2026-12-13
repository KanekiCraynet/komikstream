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
