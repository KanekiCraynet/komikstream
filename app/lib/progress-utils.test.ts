import { describe, expect, it } from "vitest";
import { dragSnapPage, genreMenuIndex, nearestSnapPage, queuedPageTarget, relativePageOffset, snapLeft } from "./progress-utils";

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
