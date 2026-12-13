import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";

type Suggestion = { slug: string; title: string; cover?: string };
export default function SearchOverlay() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => { setOpen(false); setActiveIndex(-1); }, [location.pathname, location.search]);
  useEffect(() => { setActiveIndex(-1); }, [query, suggestions]);
  useEffect(() => {
    if (!open || query.trim().length < 2) { setSuggestions([]); setSearched(false); setLoading(false); return; }
    setSearched(false); setLoading(true);
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/search-suggest?q=${encodeURIComponent(query.trim())}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : []))
        .then((rows) => { setSuggestions(Array.isArray(rows) ? rows : []); setSearched(true); setLoading(false); })
        .catch((e) => { if (e?.name !== "AbortError") { setSuggestions([]); setSearched(true); setLoading(false); } });
    }, 200);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [open, query]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <button
        type="button"
        aria-label="Buka pencarian"
        onClick={() => setOpen(true)}
        className="ks-focus flex h-12 w-12 items-center gap-2.5 rounded-lg border border-border bg-surface px-3.5 text-left text-sm text-faint transition hover:border-soft hover:text-white sm:w-56"
      >
        <svg className="h-4.5 w-4.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><circle cx="11" cy="11" r="7" /><path strokeLinecap="round" d="m20 20-3.5-3.5" /></svg>
        <span className="hidden sm:inline">Cari manga…</span>
        <kbd className="ml-auto hidden rounded border border-white/15 px-1.5 py-0.5 text-micro text-faint sm:inline">Ctrl K</kbd>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/70 px-3 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-sm sm:px-4 sm:pt-24"
          role="dialog"
          aria-modal="true"
          aria-label="Cari manga"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target) setOpen(false);
          }}
        >
          <div className="max-h-[calc(100dvh-2rem)] w-full max-w-[min(36rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-white/10 bg-elevated p-2.5 shadow-[0_32px_80px_rgb(0_0_0/0.6)]">
          <form action="/search" method="get" className="flex items-center gap-2">
            <input
              autoFocus
              required
              type="search"
              name="q"
              value={query}
              role="combobox"
              aria-expanded={suggestions.length > 0}
              aria-controls="search-suggestions"
              aria-activedescendant={activeIndex >= 0 ? `search-suggestion-${activeIndex}` : undefined}
              aria-autocomplete="list"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(event) => {
                if (!suggestions.length) return;
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  const step = event.key === "ArrowDown" ? 1 : -1;
                  setActiveIndex((current) =>
                    current < 0 ? (step > 0 ? 0 : suggestions.length - 1)
                    : (current + step + suggestions.length) % suggestions.length);
                } else if (event.key === "Home") { event.preventDefault(); setActiveIndex(0); }
                else if (event.key === "End") { event.preventDefault(); setActiveIndex(suggestions.length - 1); }
                else if (event.key === "Enter" && activeIndex >= 0) {
                  event.preventDefault();
                  const hit = suggestions[activeIndex];
                  if (hit) { setOpen(false); navigate(`/manga/${encodeURIComponent(hit.slug)}`); }
                }
              }}
              placeholder="Cari judul, judul lain, penulis, genre…"
              className="ks-focus min-h-12 min-w-0 flex-1 rounded-xl bg-ink px-4 text-base text-white placeholder:text-faint"
            />
            <button type="submit" aria-label="Cari" className="ks-focus flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-purple text-white transition hover:bg-purple-hover">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><circle cx="11" cy="11" r="7" /><path strokeLinecap="round" d="m20 20-3.5-3.5" /></svg>
            </button>
            <button type="button" aria-label="Tutup pencarian" onClick={() => setOpen(false)} className="ks-focus flex h-12 w-12 shrink-0 items-center justify-center rounded-lg text-xl text-faint hover:bg-white/10 hover:text-white">
              <span aria-hidden="true">×</span>
            </button>
          </form>
          {loading && <p className="px-4 py-6 text-center text-sm text-faint" role="status">Mencari…</p>}
          {!loading && searched && suggestions.length === 0 && (
            <div className="px-4 py-8 text-center">
              <p className="text-sm text-muted">Tidak ada hasil untuk “{query.trim()}”.</p>
              <p className="mt-1 text-xs text-faint">Coba kata kunci lain, atau jelajahi katalog.</p>
              <Link to="/manga" onClick={() => setOpen(false)} className="ks-focus ks-btn-primary mt-4">Jelajahi katalog</Link>
            </div>
          )}
          {!loading && suggestions.length > 0 && (
            <ul id="search-suggestions" role="listbox" className="mt-2 max-h-[55dvh] divide-y overflow-y-auto overscroll-contain divide-white/[0.06]" aria-label="Saran pencarian">
              {suggestions.map((s, index) => (
                <li key={s.slug} id={`search-suggestion-${index}`} role="option" aria-selected={index === activeIndex}>
                  <Link to={`/manga/${encodeURIComponent(s.slug)}`} onClick={() => setOpen(false)} onMouseEnter={() => setActiveIndex(index)} className={`ks-focus flex min-h-12 items-center gap-3 rounded-lg px-2 py-1.5 transition hover:bg-white/[0.06] ${index === activeIndex ? "bg-white/[0.08] outline outline-1 outline-purple/60" : ""}`}>
                    {s.cover ? <img referrerPolicy="no-referrer" src={s.cover} alt="" width={32} height={44} className="h-12 w-8 shrink-0 rounded bg-white/[0.08] object-cover" /> : <span className="h-12 w-8 shrink-0 rounded bg-white/[0.08]" aria-hidden="true" />}
                    <span className="truncate text-sm font-semibold text-white">{s.title}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          </div>
        </div>
      )}
    </>
  );
}
