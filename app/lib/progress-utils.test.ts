import { describe, expect, it } from "vitest";
import { snapLeft } from "./progress-utils";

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
