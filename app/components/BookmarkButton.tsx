import { useEffect, useState } from "react";
import { BOOKMARKS_EVENT, isGuestBookmarked, toggleGuestBookmark } from "~/lib/bookmarks";

interface BookmarkButtonProps {
  slug: string;
  title: string;
  cover?: string;
  chapterLabel?: string;
  variant?: "card" | "detail";
}

/**
 * Bookmark toggle stored in localStorage, so it works for guests (and
 * stays visible on /bookmark after sign-in, merged with DB bookmarks).
 * Initial render is always "not bookmarked" to match SSR; the effect
 * reads storage after hydration and keeps every button for the same
 * title in sync via BOOKMARKS_EVENT / storage events.
 */
export default function BookmarkButton({ slug, title, cover, chapterLabel, variant = "card" }: BookmarkButtonProps) {
  const [bookmarked, setBookmarked] = useState(false);

  useEffect(() => {
    const sync = () => setBookmarked(isGuestBookmarked(slug));
    sync();
    window.addEventListener(BOOKMARKS_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(BOOKMARKS_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [slug]);

  const base = variant === "card"
    ? "ks-focus mt-auto inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border text-meta font-semibold transition"
    : "ks-focus ks-btn-ghost w-full sm:w-auto";
  const state = bookmarked
    ? "border-purple bg-purple text-white hover:bg-purple-hover"
    : variant === "card"
      ? "border-border bg-elevated text-muted hover:border-purple hover:bg-purple hover:text-white"
      : "";

  return (
    <button
      type="button"
      aria-pressed={bookmarked}
      aria-label={bookmarked ? `Hapus bookmark ${title}` : `Bookmark ${title}`}
      onClick={() => setBookmarked(toggleGuestBookmark({ slug, title, cover, chapterLabel }))}
      className={`${base} ${state}`}
    >
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill={bookmarked ? "currentColor" : "none"} stroke="currentColor" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M17.593 3.322c1.1.128 1.907 1.077 1.907 2.185V21L12 17.25 4.5 21V5.507c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0 1 11.186 0z" /></svg>
      {bookmarked ? "Tersimpan" : "Bookmark"}
    </button>
  );
}
