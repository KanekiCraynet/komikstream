import { describe, expect, it } from "vitest";
import { displayTitle } from "./title";
describe("displayTitle", () => {
  it("title-cases shouty/lower source titles, keeps acronyms", () => {
    expect(displayTitle("SOLO LEVELING")).toBe("Solo Leveling");
    expect(displayTitle("the beginning after the end")).toBe("The Beginning After the End");
    expect(displayTitle("SSS-CLASS SUICIDE HUNTER")).toBe("SSS-Class Suicide Hunter");
    expect(displayTitle("lookism")).toBe("Lookism");
  });
  it("leaves mixed-case authorial titles alone", () => {
    expect(displayTitle("Re:ZERO -Starting Life-")).toBe("Re:ZERO -Starting Life-");
    expect(displayTitle("Omniscient Reader's Viewpoint")).toBe("Omniscient Reader's Viewpoint");
    expect(displayTitle("  ")).toBe("");
  });
});
