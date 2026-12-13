import { describe, expect, it } from "vitest";
import { dragSnapPage, genreMenuIndex, keyboardScrollDelta, keyboardScrollEdge, navProgressDecision, nearestSnapPage, pageLandEdge, progressPercent, queuedPageTarget, readerKeysOwnedByFocusedControl, relativePageOffset, snapLeft, wheelOverscrollStep, type WheelOverscrollState } from "./progress-utils";

describe("snapLeft", () => {
  it("is exact when the container sits at the wrapper edge", () => {
    expect(snapLeft(0, 0)).toBe(0);
    expect(snapLeft(768, 0)).toBe(768);
    expect(snapLeft(1536, 0)).toBe(1536);
  });

  it("subtracts the container inset (centred wrapper / root padding)", () => {
    // Slide 2 in a 768px reader centred with a 48px inset: raw
    // offsetLeft overshoots the snap point by exactly that inset.
    expect(snapLeft(48 + 768, 48)).toBe(768);
    expect(snapLeft(48, 48)).toBe(0);
  });

  it("never goes negative", () => {
    expect(snapLeft(0, 48)).toBe(0);
  });
});

describe("reader navigation polish", () => {
  it("queues rapid presses from the in-flight target", () => {
    expect(queuedPageTarget(null, 2, 1, 10)).toBe(3);
    expect(queuedPageTarget(3, 2, 1, 10)).toBe(4);
    expect(queuedPageTarget(9, 2, 1, 10)).toBe(9);
    expect(queuedPageTarget(0, 2, -1, 10)).toBe(0);
  });

  it("snaps a desktop drag to the nearest slide", () => {
    expect(nearestSnapPage(0, 768, 10)).toBe(0);
    expect(nearestSnapPage(380, 768, 10)).toBe(0);
    expect(nearestSnapPage(400, 768, 10)).toBe(1);
    expect(nearestSnapPage(99999, 768, 10)).toBe(9);
  });

  it("flicks one page from the drag start below half a slide", () => {
    // Dragged 120px of 768 towards later pages, released fast.
    expect(dragSnapPage(768 + 120, 768, 10, 0.8, 1)).toBe(2);
    expect(dragSnapPage(768 - 120, 768, 10, -0.8, 1)).toBe(0);
    // Slow release rests on the nearest slide instead.
    expect(dragSnapPage(768 + 120, 768, 10, 0.1, 1)).toBe(1);
    // A hard flick already past the next slide keeps the landing.
    expect(dragSnapPage(768 * 2 + 500, 768, 10, 0.9, 1)).toBe(3);
    // Flicks clamp at the chapter edges.
    expect(dragSnapPage(0, 768, 10, -1, 0)).toBe(0);
    expect(dragSnapPage(768 * 9, 768, 10, 1, 9)).toBe(9);
  });

  it("navigates the genre grid by arrows without wrapping", () => {
    expect(genreMenuIndex(0, "ArrowRight", 20)).toBe(1);
    expect(genreMenuIndex(0, "ArrowDown", 20)).toBe(2);
    expect(genreMenuIndex(5, "ArrowUp", 20)).toBe(3);
    expect(genreMenuIndex(0, "ArrowLeft", 20)).toBe(0);
    expect(genreMenuIndex(19, "ArrowDown", 20)).toBe(19);
    expect(genreMenuIndex(7, "Home", 20)).toBe(0);
    expect(genreMenuIndex(7, "End", 20)).toBe(19);
    expect(genreMenuIndex(7, "x", 20)).toBe(-1);
  });

  it("preserves relative position inside a page", () => {
    expect(relativePageOffset(150, 100, 200)).toBe(0.25);
    expect(relativePageOffset(50, 100, 200)).toBe(0);
    expect(relativePageOffset(500, 100, 200)).toBe(1);
    expect(relativePageOffset(150, 100, 0)).toBe(0);
  });
});

describe("keyboard vertical scroll", () => {
  it("steps arrows and pages by viewport fraction", () => {
    expect(keyboardScrollDelta("ArrowDown", 1000)).toBe(400);
    expect(keyboardScrollDelta("ArrowUp", 1000)).toBe(-400);
    expect(keyboardScrollDelta("PageDown", 1000)).toBe(900);
    expect(keyboardScrollDelta("PageUp", 1000)).toBe(-900);
    expect(keyboardScrollDelta(" ", 1000)).toBe(900);
    expect(keyboardScrollDelta(" ", 1000, true)).toBe(-900);
  });

  it("ignores non-scroll keys and floors tiny viewports", () => {
    expect(keyboardScrollDelta("ArrowLeft", 1000)).toBeNull();
    expect(keyboardScrollDelta("a", 1000)).toBeNull();
    expect(keyboardScrollDelta("ArrowDown", 100)).toBe(80);
  });

  it("jumps Home/End to the slide edge", () => {
    expect(keyboardScrollEdge("Home")).toBe("top");
    expect(keyboardScrollEdge("End")).toBe("bottom");
    expect(keyboardScrollEdge("ArrowDown")).toBeNull();
  });
});

describe("page turn landing", () => {
  it("resets forward turns to the top, backward to the bottom", () => {
    expect(pageLandEdge(2, 3)).toBe("top");
    expect(pageLandEdge(2, 5)).toBe("top");
    expect(pageLandEdge(3, 2)).toBe("bottom");
    expect(pageLandEdge(5, 2)).toBe("bottom");
  });

  it("does not reset when the page did not change", () => {
    expect(pageLandEdge(2, 2)).toBeNull();
  });
});

describe("wheel overscroll symmetric cooldown", () => {
  const fresh: WheelOverscrollState = { accumulated: 0, lastAt: 0, cooldownUntil: 0 };

  it("accumulates small trackpad deltas before turning", () => {
    const a = wheelOverscrollStep(fresh, 25, 1000);
    expect(a.turn).toBe(0);
    const b = wheelOverscrollStep(a.state, 25, 1050);
    expect(b.turn).toBe(0);
    const c = wheelOverscrollStep(b.state, 25, 1100);
    expect(c.turn).toBe(1);
  });

  it("turns on one mouse-wheel notch in either direction", () => {
    expect(wheelOverscrollStep(fresh, 100, 1000).turn).toBe(1);
    expect(wheelOverscrollStep(fresh, -100, 1000).turn).toBe(-1);
  });

  it("swallows the momentum tail for the same cooldown both ways", () => {
    for (const dir of [1, -1] as const) {
      const turned = wheelOverscrollStep(fresh, 100 * dir, 1000);
      expect(turned.turn).toBe(dir);
      // Tail deltas inside the cooldown never turn again.
      const tail = wheelOverscrollStep(turned.state, 100 * dir, 1300);
      expect(tail.turn).toBe(0);
      const tail2 = wheelOverscrollStep(tail.state, 100 * dir, 1699);
      expect(tail2.turn).toBe(0);
      // After the cooldown a fresh deliberate overscroll turns.
      expect(wheelOverscrollStep(tail2.state, 100 * dir, 1700).turn).toBe(dir);
    }
  });

  it("restarts accumulation on direction flip or idle pause", () => {
    const a = wheelOverscrollStep(fresh, 50, 1000);
    const flipped = wheelOverscrollStep(a.state, -50, 1050);
    expect(flipped.turn).toBe(0);
    expect(flipped.state.accumulated).toBe(-50);
    const stale = wheelOverscrollStep(a.state, 50, 2000);
    expect(stale.turn).toBe(0);
    expect(stale.state.accumulated).toBe(50);
  });
});

describe("reader keys vs focused controls", () => {
  it("leaves arrows/space to every interactive control", () => {
    for (const tag of ["A", "BUTTON", "SELECT", "INPUT", "TEXTAREA", "SUMMARY"]) {
      expect(readerKeysOwnedByFocusedControl(tag, false, false)).toBe(true);
    }
    expect(readerKeysOwnedByFocusedControl("DIV", true, false)).toBe(true);
    expect(readerKeysOwnedByFocusedControl("SPAN", false, true)).toBe(true);
  });

  it("fires from the reading surface and body only", () => {
    expect(readerKeysOwnedByFocusedControl("BODY", false, false)).toBe(false);
    expect(readerKeysOwnedByFocusedControl("DIV", false, false)).toBe(false);
    expect(readerKeysOwnedByFocusedControl(undefined, false, false)).toBe(false);
  });
});

describe("nav progress sync", () => {
  const base = { target: 5, observed: 3, now: 1000, lockUntil: 1700, deadline: 3500, lastScrollAt: 950 };

  it("syncs freely with no queued turn", () => {
    expect(navProgressDecision({ ...base, target: null })).toBe("sync-observed");
  });

  it("accepts the target once the centre line reaches it", () => {
    expect(navProgressDecision({ ...base, observed: 5 })).toBe("accept-target");
  });

  it("never reverts progress while the queued scroll travels", () => {
    expect(navProgressDecision(base)).toBe("wait");
    // Lock expired but smooth scroll still emitting events.
    expect(navProgressDecision({ ...base, now: 2000, lastScrollAt: 1950 })).toBe("wait");
  });

  it("resyncs to reality after an interrupted scroll settles", () => {
    // Scroll stopped short of the target.
    expect(navProgressDecision({ ...base, now: 2000, lastScrollAt: 1700 })).toBe("sync-observed");
    // Deadline passed even though events keep arriving.
    expect(navProgressDecision({ ...base, now: 3600, lastScrollAt: 3550 })).toBe("sync-observed");
  });
});

describe("progressPercent", () => {
  it("is null when the total is unknown (no invented percent)", () => {
    expect(progressPercent(3, undefined)).toBeNull();
    expect(progressPercent(3, null)).toBeNull();
    expect(progressPercent(3, 0)).toBeNull();
  });

  it("counts the 0-based page inclusively and clamps past the end", () => {
    expect(progressPercent(0, 20)).toBe(5);
    expect(progressPercent(9, 20)).toBe(50);
    expect(progressPercent(19, 20)).toBe(100);
    expect(progressPercent(25, 20)).toBe(100);
    expect(progressPercent(-2, 20)).toBe(5);
  });
});
