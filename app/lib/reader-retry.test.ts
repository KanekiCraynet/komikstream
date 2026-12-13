import { describe, expect, it } from "vitest";
import {
  READER_MAX_ATTEMPTS, readerAttemptSource, readerAttemptsExhausted, readerRetryDelay,
} from "./reader-retry";
import { currentPageFromRects } from "./progress-utils";

describe("reader auto-retry", () => {
  it("alternates primary/alternate across attempts", () => {
    const seq = Array.from({ length: READER_MAX_ATTEMPTS }, (_, i) =>
      readerAttemptSource(i, "P", "A"));
    expect(seq).toEqual(["P", "A", "P", "A", "P", "A"]);
  });
  it("backs off exponentially with a cap, exhausts at max", () => {
    expect(readerRetryDelay(0)).toBe(0);
    expect(readerRetryDelay(1)).toBe(600);
    expect(readerRetryDelay(2)).toBe(1200);
    expect(readerRetryDelay(5)).toBe(8000);
    expect(readerRetryDelay(9)).toBe(8000);
    expect(readerAttemptsExhausted(READER_MAX_ATTEMPTS - 2)).toBe(false);
    expect(readerAttemptsExhausted(READER_MAX_ATTEMPTS - 1)).toBe(true);
  });
});

describe("currentPageFromRects (history on scroll)", () => {
  it("tracks tall long-strip pages by centre line", () => {
    const rects = [
      { top: -4000, bottom: 200 },   // page 1 mostly scrolled past
      { top: 200, bottom: 5200 },    // page 2 contains centre 400
      { top: 5200, bottom: 9000 },
    ];
    expect(currentPageFromRects(rects, 400)).toBe(1);
    expect(currentPageFromRects(rects, 100)).toBe(0);
    expect(currentPageFromRects(rects, 6000)).toBe(2);
  });
  it("clamps before first / after last / empty", () => {
    expect(currentPageFromRects([{ top: 100, bottom: 500 }], 0)).toBe(0);
    expect(currentPageFromRects([{ top: 0, bottom: 500 }], 9999)).toBe(0);
    expect(currentPageFromRects([], 400)).toBe(0);
  });
});
