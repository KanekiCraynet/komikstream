import { imgProxy } from "~/lib/chapter-label";

export const DEFAULT_COVER = "/images/default-cover.svg";

/** One cover fallback chain everywhere: direct -> proxy -> default.
 *  No cover at all renders the same default, so a broken Academy
 *  cover looks identical on cards, hero, lists, and detail. */
export default function CoverImage({ cover, title, className, eager = false, width, height }: {
  cover?: string; title: string; className?: string; eager?: boolean; width?: number; height?: number;
}) {
  return (
    <img referrerPolicy="no-referrer" src={cover || DEFAULT_COVER} alt={`${title} cover`}
      width={width} height={height} className={className}
      loading={eager ? "eager" : "lazy"} decoding="async"
      fetchPriority={eager ? "high" : undefined}
      onError={(e) => {
        const i = e.currentTarget;
        if (cover && !i.dataset.proxied) { i.dataset.proxied = "1"; i.src = imgProxy(cover); }
        else if (!i.src.endsWith(DEFAULT_COVER)) { i.onerror = null; i.src = DEFAULT_COVER; }
      }} />
  );
}
