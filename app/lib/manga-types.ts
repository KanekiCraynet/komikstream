import { assignChapterNumbers, chapterLabelShort, chapterNumber, formatRating, isCanonicalChapterId, latestChapter } from "./chapter-label";

export type SankaChapter = {
  title?: string;
  slug: string;
  number?: number;
  date?: string;
  releaseTime?: string;
};

export type MangaMetadata = {
  rating?: string;
  otherTitle?: string;
  /** Raw alt titles for search only; stripped before client serialization. */
  searchAlt?: string;
  status?: string;
  type?: string;
  author?: string;
  artist?: string;
  release?: string;
  series?: string;
  reader?: string;
  synopsis?: string;
  genres?: { title?: string; slug?: string; name?: string }[];
  chapters?: SankaChapter[];
};

/** Strip scraper template prefix: "Manhwa X yang dibuat oleh komikus
 *  bernama Y ini bercerita tentang ..." -> the actual story text. */
export function cleanSynopsis(raw?: string): string | undefined {
  if (!raw) return undefined;
  let s = raw.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, " ")
    .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
  // Any scraper template that ends in "bercerita tentang" within the
  // opening clause is boilerplate, whatever its exact wording
  // ("Baca komik X bahasa Indonesia ...", "Manhwa X yang dibuat ...").
  const marker = s.slice(0, 260).search(/\bbercerita tentang\s+/i);
  if (marker > 0 && /^(?:baca\s+)?(?:manga|manhwa|manhua|komik)\b/i.test(s))
    s = s.slice(marker).replace(/^bercerita tentang\s+/i, "");
  return s ? s[0].toUpperCase() + s.slice(1) : undefined;
}

/** Alt titles arrive as 8-language lists; keep at most 2 Latin-script
 *  names so the detail hero does not look like corrupted text. */
export function latinAltTitle(raw?: string): string | undefined {
  if (!raw) return undefined;
  const keep = raw.split(/[,;|/\u2022\n]+/).map((t) => t.trim())
    .filter((t) => t && /^[\x20-\x7E\u00C0-\u024F]+$/.test(t) && /[a-z]/i.test(t))
    .slice(0, 2);
  return keep.length ? keep.join(", ") : undefined;
}

/** Scraper person fields arrive dirty: "Illustrator: <b>X</b>",
 *  "X, X", "Unknown", profile URLs, trailing site boilerplate.
 *  Keep only plausible display names, deduped. */
export function cleanPersonName(raw?: unknown): string | undefined {
  const input = Array.isArray(raw)
    ? raw.filter((v) => typeof v === "string" || typeof v === "number").join(", ")
    : typeof raw === "number" ? String(raw)
    : typeof raw === "string" ? raw : "";
  if (!input.trim()) return undefined;
  let text = input
    .replace(/<[^>]*>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => { const n = parseInt(hex, 16); return n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : " "; })
    .replace(/&#(\d+);/g, (_, dec) => { const n = Number(dec); return n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : " "; })
    .replace(/&(?:amp|#38);/gi, "&").replace(/&(?:quot|#34);/gi, '"')
    .replace(/&(?:apos|#39);/gi, "'").replace(/&nbsp;/gi, " ")
    .replace(/https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+/gi, " ")
    .replace(/\b(?:baca|read)\s+(?:komik|manga|manhwa|manhua)\b.*$/i, " ")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ").trim();
  // Repeated scraper labels: "Illustrator: Illustrator: X", "Art by: X".
  const label = /^(?:author|artist|illustrator|penulis|ilustrator|komikus|art by|story by|written by|drawn by)\s*(?:\(s\))?\s*[:\-–]?\s+/i;
  while (label.test(text)) text = text.replace(label, "").trim();
  text = text.replace(/^(?:author|artist|illustrator|penulis|ilustrator|komikus)\s*[:\-–]\s*/i, "");
  text = text.replace(/\b(?:unknown|n\/a|null|none|tidak diketahui)\b/gi, " ").replace(/\s+/g, " ").trim();
  // Scraper wiki tags: "[Add ...]" leftovers and unbalanced parens
  // ("DUBU (Redice Studio, DISCIPLES (Redice Studio) [Add, Redice Studio").
  text = text.replace(/\[\s*add\b[^\]]*\]?/gi, " ").replace(/\[[^\]]*\]/g, " ")
    .replace(/\s+/g, " ").trim();
  // Close missing parens instead of stripping them. A comma inside an
  // unclosed paren followed by another "(" is the person separator
  // with its ")" lost: "DUBU (Redice Studio, DISCIPLES (Redice Studio)"
  // -> "DUBU (Redice Studio), DISCIPLES (Redice Studio)".
  text = text.replace(/\(([^()]*),\s*(?=[^()]*\()/g, "($1), ");
  {
    let depth = 0; let balanced = "";
    for (const ch of text) {
      if (ch === "(") depth++;
      else if (ch === ")") { if (!depth) continue; depth--; }
      balanced += ch;
    }
    text = (balanced + ")".repeat(depth)).replace(/\s+/g, " ").trim();
  }
  if (!text || /^(?:-|—)$/.test(text)) return undefined;
  const seen = new Set<string>();
  // Split on separators outside parens only, so "(Redice Studio)"
  // stays attached to its person.
  const parts: string[] = []; let depth = 0; let cur = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    const sep = depth === 0 && (",;|/&".includes(ch)
      || /^\s+(?:and|dan)\s+/i.test(text.slice(i)));
    if (sep) {
      parts.push(cur); cur = "";
      const word = text.slice(i).match(/^\s+(?:and|dan)\s+/i);
      if (word) i += word[0].length - 1;
    } else cur += ch;
  }
  parts.push(cur);
  const names = parts
    .map((n) => n
      .replace(/^(?:author|artist|illustrator|penulis|ilustrator|komikus)\s*[:\-–]\s*/i, "")
      .replace(/\s*\((?:studio|team|artist|illustrator)\)\s*$/i, "")
      .replace(/^[\s\-–—:;,.()[\]]+|[\s\-–—:;,.()[\]]+$/g, (m) => (m.includes(")") ? ")" : "")).trim())
    .filter((n) => {
      const key = n.toLowerCase();
      if (!n || n.length > 80 || !/[a-z\u00c0-\u024f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/i.test(n)) return false;
      if (/^(?:unknown|n\/?a|null|none|tidak diketahui|studio|team)$/i.test(n) || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 4);
  const parenText = new Set(names.flatMap((n) =>
    [...n.matchAll(/\(([^()]+)\)/g)].map((m) => m[1].trim().toLowerCase())));
  const joined = names.filter((n) => !parenText.has(n.toLowerCase())).join(", ");
  return joined && joined.length <= 160 ? joined : joined.slice(0, 160).trim() || undefined;
}

export function parseMangaMetadata(raw: unknown): MangaMetadata {
  if (!Array.isArray(raw) || typeof raw[0] !== "object" || raw[0] === null) return {};
  const m = { ...(raw[0] as Record<string, unknown>) } as MangaMetadata &
    Record<string, unknown>;
  // Normalize alternate keys from older scrapes / backup backfill.
  const str = (v: unknown) =>
    typeof v === "string" && v.trim() ? v : typeof v === "number" ? String(v) : undefined;
  m.synopsis = cleanSynopsis(str(m.synopsis) ?? str(m.description) ?? str(m.summary));
  m.rating = formatRating(m.rating ?? str(m.score));
  m.author = cleanPersonName(m.author) ?? cleanPersonName(m.authors);
  m.artist = cleanPersonName(m.artist) ?? cleanPersonName(m.illustrator) ?? cleanPersonName(m.artists);
  delete m.illustrator;
  m.searchAlt = [str(m.otherTitle), str(m.alternativeTitle), str(m.alternativeTitles), str(m.altTitle)]
    .filter(Boolean).join(", ") || undefined;
  m.otherTitle = latinAltTitle(m.searchAlt);
  m.release ||=  str(m.releaseYear);
  // Display metadata in Indonesian, one spelling everywhere (cards,
  // detail, JSON-LD): scraper status/type arrive in mixed ID/EN.
  if (typeof m.status === "string") {
    const st = m.status.trim().toLowerCase();
    m.status = /berjalan|ongoing|on going|publishing|updating/.test(st) ? "Berjalan"
      : /tamat|completed|complete|finished|end/.test(st) ? "Tamat" : m.status.trim();
  }
  {
    const hay = `${typeof m.type === "string" ? m.type : ""} ${JSON.stringify(m.genres ?? "")}`.toLowerCase();
    m.type = /\bmanhwa\b/.test(hay) ? "Manhwa" : /\bmanhua\b/.test(hay) ? "Manhua"
      : /\bmanga\b/.test(hay) ? "Manga" : undefined;
  }
  if (typeof m.release === "string") {
    const year = m.release.match(/(?:19|20)\d{2}/);
    if (year) m.release = year[0];
  }
  m.reader ||=  str(m.viewCount);
  if (typeof m.series === "string") m.series = m.series.replace(/^series\s*:\s*/i, "").trim() || undefined;
  for (const k of ["synopsis", "rating", "author", "artist", "status", "type"] as const)
    if (typeof m[k] === "string" && (!(m[k] as string).trim() || (m[k] as string).trim() === "-")) delete m[k];
  return m;
}

export type GenreItem = { name: string; slug: string };

/** Comic types are not genres. */
const COMIC_TYPES = new Set(["manhwa", "manga", "manhua", "latest", "update", "new"]);
const GENRE_ALIASES: Record<string,string> = { supranatural: "Supernatural", supernatural: "Supernatural" };
const normGenre = (n: string) => GENRE_ALIASES[n.trim().toLowerCase()] ?? n.trim();
const isChapterTag = (n: string) => /^chapter[-\s]*\d/i.test(n.trim());
/** Canonical genre slug from any spelling ("Martial Arts",
 *  "martial_arts", "/genres/Martial-Arts/" all -> "martial-arts").
 *  Source slugs vary per scrape; pills, URLs and filtering must agree
 *  or the active pill vanishes under combined filters. */
export function genreSlugify(raw?: string | null): string {
  if (!raw) return "";
  let s = raw.trim().toLowerCase();
  try { s = decodeURIComponent(s); } catch { /* keep raw */ }
  s = s.replace(/^\/?genres?\//, "").replace(/\/$/, "");
  const alias = GENRE_ALIASES[s.replace(/[-_]+/g, " ")] ?? GENRE_ALIASES[s];
  if (alias) s = alias.toLowerCase();
  return s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** Genre may be an array of {name,slug} objects, a plain string (e.g. "Action"),
 *  or nested under metadata[0].genres. Collect and dedupe any shape. */
export function extractGenres(raw: unknown): GenreItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Map<string, string>();
  const walk = (value: unknown) => {
    if (typeof value === "string" && value.trim()) {
      const name = normGenre(value);
      const slug = genreSlugify(name);
      if (!COMIC_TYPES.has(name.toLowerCase()) && !isChapterTag(name) && slug && !seen.has(slug)) seen.set(slug, name);
    } else if (Array.isArray(value)) {
      for (const item of value) walk(item);
    } else if (value && typeof value === "object") {
      const obj = value as Record<string, unknown>;
      const add = (name: string, slug?: unknown) => {
        const n = normGenre(name);
        const gslug = genreSlugify(n);
        if (!n || !gslug || COMIC_TYPES.has(n.toLowerCase()) || isChapterTag(n)) return;
        if (seen.has(gslug)) return;
        seen.set(gslug, n); void slug;
      };
      if (!Array.isArray(obj.chapters)) {
        if (typeof obj.name === "string") add(obj.name, obj.slug);
        else if (typeof obj.title === "string") add(obj.title, obj.slug);
      }
      for (const key of ["genres", "items", "tags"]) if (Array.isArray(obj[key])) walk(obj[key]);
    }
  };
  for (const item of raw) walk(item);
  return [...seen.entries()]
    .map(([slug, name]) => ({ name, slug }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** True when the manga carries the given genre slug. Accepts canonical
 *  slug, any spelling variant, and legacy source slugs already in URLs. */
export function hasGenre(row: { genres: unknown; chapters: unknown }, slug: string): boolean {
  const want = genreSlugify(slug);
  if (!want) return false;
  const all = [...extractGenres(row.genres), ...extractGenres(parseMangaMetadata(row.chapters).genres)];
  if (all.some((genre) => genre.slug === want)) return true;
  const sourceSlugs = new Set<string>();
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      if (typeof o.slug === "string") sourceSlugs.add(genreSlugify(o.slug));
      Object.values(o).forEach(walk);
    }
  };
  walk(row.genres); walk(parseMangaMetadata(row.chapters).genres);
  return sourceSlugs.has(want);
}

/** Extract the raw latest-chapter slug from metadata JSON. */
export function getLatestChapterSlug(raw: unknown): string | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const item = raw[0];
  if (typeof item !== "object" || item === null) return undefined;
  const value = ((item as Record<string, unknown>).slug ??
    (item as Record<string, unknown>).chapterId ??
    (item as Record<string, unknown>).chapter) as string | undefined;
  return isCanonicalChapterId(value) ? value : undefined;
}

/** Metadata may live in chapters[0] or genres[0]; merge both, chapters wins. */
export function mergeMetadata(chapters: unknown, genres?: unknown): MangaMetadata {
  const clean = (m: MangaMetadata) =>
    Object.fromEntries(
      Object.entries(m).filter(([, v]) => v !== undefined && v !== "" && v !== null),
    );
  return { ...clean(parseMangaMetadata(genres)), ...clean(parseMangaMetadata(chapters)) };
}
/** THE rating for a title — single source for search, catalog, home and
 *  detail. Chapters blob wins over genres blob; never read rating from
 *  one blob alone (trending did, and disagreed with detail). */
export function ratingOf(chapters: unknown, genres?: unknown): string | undefined {
  return mergeMetadata(chapters, genres).rating;
}

/** Chapter list from metadata JSON (fallback when KomikChapter rows absent). */
export function metadataChapters(chapters: unknown, genres?: unknown): SankaChapter[] {
  const list = mergeMetadata(chapters, genres).chapters;
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  return list.filter((c) => c && isCanonicalChapterId(c.slug)
    && !seen.has(c.slug) && (seen.add(c.slug), true));
}

/** Trim metadata JSON before it is serialized to the client. The raw
 *  chapters[0] blob embeds the full chapter list (hundreds of entries);
 *  cards/hero only need the head fields + first few chapters. */
export function slimMetadata(raw: unknown, keepChapters = 3): unknown {
  if (!Array.isArray(raw) || typeof raw[0] !== "object" || raw[0] === null) return raw;
  const head = { ...(raw[0] as Record<string, unknown>) };
  if (typeof head.synopsis === "string") head.synopsis = cleanSynopsis(head.synopsis);
  if (typeof head.description === "string") head.description = cleanSynopsis(head.description);
  head.author = cleanPersonName(head.author) ?? cleanPersonName(head.authors);
  head.artist = cleanPersonName(head.artist) ?? cleanPersonName(head.illustrator) ?? cleanPersonName(head.artists);
  delete head.illustrator;
  if (!head.author) delete head.author;
  if (!head.artist) delete head.artist;
  const alt = latinAltTitle(
    typeof head.otherTitle === "string" ? head.otherTitle
    : typeof head.alternativeTitle === "string" ? head.alternativeTitle : undefined);
  if (alt) head.otherTitle = alt; else delete head.otherTitle;
  delete head.alternativeTitle;
  delete head.searchAlt;
  if (Array.isArray(head.chapters))
    // Keep the LATEST chapters, whatever order the source stored:
    // slicing the head kept the oldest when the list was ascending.
    head.chapters = assignChapterNumbers(head.chapters
      .filter((c: any) => c && isCanonicalChapterId(c.slug)))
      .sort((a: any, b: any) => b.number - a.number)
      .slice(0, keepChapters);
  return [head];
}

/** Latest chapter slug + short label from full metadata, computed before
 *  slimming. Max number wins; index-from-oldest when slugs carry none. */
export function latestChapterMeta(chapters: unknown, genres?: unknown) {
  const list = metadataChapters(chapters, genres);
  const latest = latestChapter(list);
  if (!latest) return undefined;
  // Count dedupes same-number re-upload variants, like detail/catalog.
  const seen = new Set<number>();
  let count = 0;
  for (const c of list) {
    const n = typeof c.number === "number" && Number.isFinite(c.number)
      ? c.number : chapterNumber([c.title, c.slug]);
    if (n !== null) { if (seen.has(n)) continue; seen.add(n); }
    count++;
  }
  return { slug: latest.slug, label: chapterLabelShort([latest.title, latest.slug], latest.number), count };
}

/** Single genre list for every surface: both blobs, deduped, sorted. */
export function genresOf(chapters: unknown, genres?: unknown): GenreItem[] {
  const seen = new Map<string, string>();
  for (const g of [...extractGenres(genres), ...extractGenres(chapters),
    ...extractGenres(parseMangaMetadata(chapters).genres),
    ...extractGenres(parseMangaMetadata(genres).genres)])
    if (!seen.has(g.slug)) seen.set(g.slug, g.name);
  return [...seen.entries()].map(([slug, name]) => ({ name, slug }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
