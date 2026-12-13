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
