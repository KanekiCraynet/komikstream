const ACRONYMS = new Set(["AI","CEO","ID","MMORPG","NPC","OTAKU","PVP","RPG","SSS","SS","VR","XR"]);
const SMALL = new Set(["a","an","and","as","at","by","dan","dari","di","for","in","ke","of","on","or","the","to","vs","yang"]);
const ROMAN = /^(?=[ivxlcdm]+$)m{0,4}(cm|cd|d?c{0,3})(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/i;

/** Display casing for source titles that arrive ALL-CAPS or all-lower.
 *  Mixed-case titles are authorial (e.g. "Re:ZERO") and pass through. */
export function displayTitle(raw?: string | null): string {
  const title = (raw ?? "").trim().replace(/\s+/g, " ");
  if (!title) return title;
  const letters = title.replace(/[^A-Za-z]/g, "");
  if (!letters || (letters !== letters.toUpperCase() && letters !== letters.toLowerCase())) return title;
  return title.split(" ").map((word, i) => word.split("-").map((part, j) => {
    word = part; i = i + j;
    const core = word.replace(/[^A-Za-z]/g, "");
    if (!core) return word;
    const upper = core.toUpperCase();
    if (ACRONYMS.has(upper) || (core.length > 1 && ROMAN.test(core) && i > 0))
      return word.replace(/[A-Za-z]+/, upper);
    if (i > 0 && SMALL.has(core.toLowerCase())) return word.toLowerCase();
    return word.toLowerCase().replace(/[a-z]/, (c) => c.toUpperCase())
      .replace(/'s\b/g, "'s");
  }).join("-")).join(" ");
}
