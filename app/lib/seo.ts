import type { MetaDescriptor } from "react-router";

/** Canonical production origin. Canonical/OG URLs must not follow the
 *  request host (preview deployments, www) or duplicates get indexed. */
export const SITE_ORIGIN = "https://kuromanga.id";
export const SITE_NAME = "KuroManga";
export const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/og-default.png`;
export const SITE_DESCRIPTION =
  "Baca manga, manhwa, dan manhua bahasa Indonesia di KuroManga — update chapter terbaru, katalog lengkap, dan reader nyaman di ponsel maupun desktop.";

/** Word-safe truncation for meta descriptions (~155 chars). */
export function truncateDescription(text: string, max = 155): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 60 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

type SeoOptions = {
  title: string;
  description?: string;
  /** Path only, e.g. "/manga/wind-breaker". Omit for noindex pages. */
  path?: string;
  image?: string | null;
  type?: "website" | "article" | "book";
  noindex?: boolean;
  jsonLd?: Record<string, unknown> | Record<string, unknown>[];
};

/** One place for title/description/OG/Twitter/canonical/hreflang/JSON-LD
 *  so every route ships the same complete set instead of title-only. */
export function seoMeta({ title, description, path, image, type = "website", noindex, jsonLd }: SeoOptions): MetaDescriptor[] {
  const desc = truncateDescription(description || SITE_DESCRIPTION);
  const ogImage = image || DEFAULT_OG_IMAGE;
  const url = path ? `${SITE_ORIGIN}${path}` : undefined;
  const meta: MetaDescriptor[] = [
    { title },
    { name: "description", content: desc },
    { property: "og:site_name", content: SITE_NAME },
    { property: "og:title", content: title },
    { property: "og:description", content: desc },
    { property: "og:type", content: type },
    { property: "og:locale", content: "id_ID" },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: desc },
  ];
  if (url) {
    meta.push(
      { property: "og:url", content: url },
      { tagName: "link", rel: "canonical", href: url },
      // Single-language site: declare id + x-default so search engines
      // never guess a locale variant that does not exist.
      { tagName: "link", rel: "alternate", hrefLang: "id", href: url },
      { tagName: "link", rel: "alternate", hrefLang: "x-default", href: url },
    );
  }
  meta.push(
    { property: "og:image", content: ogImage },
    { property: "og:image:alt", content: title },
    { name: "twitter:image", content: ogImage },
  );
  if (!image) meta.push(
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
  );
  if (noindex) meta.push({ name: "robots", content: "noindex, nofollow" });
  if (jsonLd) {
    for (const block of Array.isArray(jsonLd) ? jsonLd : [jsonLd]) {
      meta.push({ "script:ld+json": block });
    }
  }
  return meta;
}

export function websiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: `${SITE_ORIGIN}/`,
    inLanguage: "id",
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${SITE_ORIGIN}/search?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  };
}

export function breadcrumbJsonLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: `${SITE_ORIGIN}${item.path}`,
    })),
  };
}
