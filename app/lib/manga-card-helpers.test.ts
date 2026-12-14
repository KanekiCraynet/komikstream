import { describe, expect, it } from "vitest";
import { truncateSynopsis } from "./manga-card-helpers";
describe("truncateSynopsis", () => {
  it("never ends comma+ellipsis", () => {
    const out = truncateSynopsis("kata ".repeat(60) + ", lanjut ".repeat(20), 100);
    expect(out.endsWith(",…")).toBe(false); expect(out.endsWith("…")).toBe(true);
  });
  it("short text untouched, empty fallback", () => {
    expect(truncateSynopsis("Halo, dunia.")).toBe("Halo, dunia.");
    expect(truncateSynopsis(undefined)).toContain("belum tersedia");
  });
});
