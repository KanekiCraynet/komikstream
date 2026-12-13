import { describe, expect, it } from "vitest";
import { formatCountId, formatViewsId, parseViewCount } from "./format";

describe("Indonesian number format", () => {
  it("groups thousands with dots", () => {
    expect(formatCountId(12345)).toBe("12.345");
    expect(formatCountId(88)).toBe("88");
  });
  it("parses source view counts", () => {
    expect(parseViewCount("12.345")).toBe(12345);
    expect(parseViewCount("12,3 rb")).toBe(12300);
    expect(parseViewCount("1.2M")).toBe(1200000);
    expect(parseViewCount("3 jt pembaca")).toBe(3000000);
    expect(parseViewCount("-")).toBe(0);
  });
  it("formats compact views in id-ID", () => {
    expect(formatViewsId(12345)).toContain("12");
    expect(formatViewsId("1.2M")).toContain("1,2");
    expect(formatViewsId("-")).toBeUndefined();
  });
});
