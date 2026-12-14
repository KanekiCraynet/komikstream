import { useEffect, useRef, useState } from "react";
import { genreMenuIndex } from "~/lib/progress-utils";
import { Link, useLocation, useNavigation } from "react-router";
import type { GenreItem } from "~/lib/manga-types";
import SearchOverlay from "~/components/SearchOverlay";
import BottomNav from "~/components/BottomNav";

export default function SiteFrame({ genres, children }: { genres: GenreItem[]; children: React.ReactNode }) {
  const navigation = useNavigation();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [genreOpen, setGenreOpen] = useState(false);
  const genreRef = useRef<HTMLDetailsElement>(null);
  const genreSummaryRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLDetailsElement>(null);
  // <details> survives client navigation; close both menus on route change.
  useEffect(() => { setMenuOpen(false); setGenreOpen(false); }, [location.pathname, location.search]);
  // Escape closes the genre dropdown / mobile menu (search has its
  // own) and returns focus to the toggle that opened it; a pointer
  // press outside either menu closes it too.
  useEffect(() => {
    if (!genreOpen && !menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (genreOpen) { setGenreOpen(false); genreSummaryRef.current?.focus(); }
      if (menuOpen) { setMenuOpen(false); menuRef.current?.querySelector("summary")?.focus(); }
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (genreOpen && !genreRef.current?.contains(target)) setGenreOpen(false);
      if (menuOpen && !menuRef.current?.contains(target)) setMenuOpen(false);
    };
    // Scrolling the page (or the reader slide behind the menu)
    // closes it instead of leaving it hanging over new content.
    // Capture phase sees slide/container scrolls too; the menu's
    // own internal scroll is exempt.
    const onScroll = (event: Event) => {
      const target = event.target as Node;
      if (genreOpen && !genreRef.current?.contains(target)) setGenreOpen(false);
      if (menuOpen && !menuRef.current?.contains(target)) setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, [genreOpen, menuOpen]);
  // Focus leaving a menu (Tab past the last item, click on another
  // control) closes it instead of leaving it hanging open.
  const closeOnBlur = (close: () => void) => (event: React.FocusEvent<HTMLDetailsElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) close();
  };
  // Tab leaves the menu entirely (menu pattern): close it and move
  // focus to the next/previous focusable outside it, instead of
  // tabbing through every genre. Closing hides the focused item,
  // so focus is placed explicitly after the close renders.
  const closeOnTab = (close: () => void) => (event: React.KeyboardEvent<HTMLDetailsElement>) => {
    if (event.key !== "Tab") return;
    const details = event.currentTarget;
    const focusable = [...document.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), summary, select, input, [tabindex]:not([tabindex="-1"])',
    )].filter((el) => el.offsetParent !== null || el === document.activeElement);
    const outside = focusable.filter((el) => !details.contains(el));
    const summary = details.querySelector("summary");
    const summaryIndex = summary ? focusable.indexOf(summary) : -1;
    const target = event.shiftKey
      ? [...outside].reverse().find((el) => focusable.indexOf(el) < summaryIndex)
      : outside.find((el) => focusable.indexOf(el) > summaryIndex);
    event.preventDefault();
    close();
    if (target) requestAnimationFrame(() => target.focus());
  };
  // Genre grid keyboard: arrows move in the 2-column grid,
  // Home/End jump, ArrowDown/Up on the toggle opens into the grid,
  // and a letter key cycles genres starting with it.
  const onGenreKeyDown = (event: React.KeyboardEvent<HTMLDetailsElement>) => {
    if (event.key === "Tab") { closeOnTab(() => setGenreOpen(false))(event); return; }
    const items = [...event.currentTarget.querySelectorAll<HTMLAnchorElement>("[data-genre-item]")];
    if (!items.length) return;
    const current = items.indexOf(document.activeElement as HTMLAnchorElement);
    if (current < 0) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        setGenreOpen(true);
        requestAnimationFrame(() => items[event.key === "ArrowDown" ? 0 : items.length - 1]?.focus());
      }
      return;
    }
    const next = genreMenuIndex(current, event.key, items.length);
    if (next >= 0) { event.preventDefault(); items[next]?.focus(); return; }
    if (/^[a-z]$/i.test(event.key)) {
      const letter = event.key.toLowerCase();
      const ordered = [...items.slice(current + 1), ...items.slice(0, current + 1)];
      const match = ordered.find((item) => item.textContent?.trim().toLowerCase().startsWith(letter));
      if (match) { event.preventDefault(); match.focus(); }
    }
  };
  const loading = navigation.state !== "idle";
  // Reader routes hide BottomNav but keep the reader's fixed
  // chapter bar (h-16 + border + safe-area) at every viewport:
  // reserve exactly that below the footer so its last row/links
  // are never covered at page end (desktop had md:pb-0 and the
  // bar sat on the footer). Other routes reserve the mobile
  // BottomNav height only.
  const isReader = location.pathname.startsWith("/chapter/") || location.pathname.includes("-chapter-");
  return (
    <div className={`flex min-h-screen flex-col bg-ink ${isReader ? "pb-[calc(65px+env(safe-area-inset-bottom,0px))]" : "pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0"}`}>
      <header className="sticky top-0 z-50 border-b border-border bg-ink shadow-[0_2px_16px_rgb(0_0_0/0.35)]">
        <div className="ks-container flex h-16 items-center">
          <div className="flex h-full items-center gap-4">
            <details ref={menuRef} className="group relative md:hidden" open={menuOpen} onToggle={(e) => setMenuOpen(e.currentTarget.open)} onBlur={closeOnBlur(() => setMenuOpen(false))} onKeyDown={closeOnTab(() => setMenuOpen(false))}>
              <summary className="ks-focus flex h-12 w-12 cursor-pointer list-none items-center justify-center rounded-lg text-white transition hover:bg-white/10 [&::-webkit-details-marker]:hidden" aria-label="Buka menu navigasi">
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h10" /></svg>
              </summary>
              <nav onClick={() => setMenuOpen(false)} className="absolute left-0 top-full mt-1 max-h-[calc(100dvh-5rem)] w-[min(16rem,calc(100vw-1.5rem))] overflow-y-auto overscroll-contain rounded-2xl border border-white/10 bg-elevated p-2 shadow-[0_24px_60px_rgb(0_0_0/0.5)]" aria-label="Navigasi seluler">
                <MobileNavLink to="/">Beranda</MobileNavLink>
                <MobileNavLink to="/manga">Katalog</MobileNavLink>
                <div className="px-3 pb-1 pt-2.5 text-xs font-semibold uppercase tracking-wider text-faint">Genre</div>
                {genres.map((genre) => (
                  <MobileNavLink key={genre.slug} to={`/manga?genre=${genre.slug}`}>{genre.name}</MobileNavLink>
                ))}
              </nav>
            </details>

            <Link to="/" className="ks-focus flex min-h-12 shrink-0 items-center gap-2 rounded-xl pr-1 sm:gap-2.5" aria-label="Beranda KuroManga">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-purple font-display text-lg font-extrabold text-white" aria-hidden="true">K</span>
              <span className="font-display text-lg font-extrabold tracking-tight">Kuro<span className="text-purple-soft">Manga</span></span>
            </Link>

            <nav className="hidden h-full items-center text-sm md:flex" aria-label="Navigasi utama">
              <NavLink to="/">Beranda</NavLink>
              <NavLink to="/manga">Katalog</NavLink>
              <details ref={genreRef} className="group relative h-full" open={genreOpen} onToggle={(e) => setGenreOpen(e.currentTarget.open)} onBlur={closeOnBlur(() => setGenreOpen(false))} onKeyDown={onGenreKeyDown}>
                <summary ref={genreSummaryRef} className="ks-focus flex h-full cursor-pointer list-none items-center gap-1 px-3 text-sm font-semibold text-muted transition hover:text-white [&::-webkit-details-marker]:hidden" aria-label="Daftar genre" aria-haspopup="menu" aria-expanded={genreOpen}>
                  Genre
                  <svg className="h-3.5 w-3.5 transition-transform group-open:rotate-180" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" /></svg>
                </summary>
                <div role="menu" aria-label="Genre" className="absolute right-0 top-full z-50 mt-1 grid max-h-[70vh] w-64 grid-cols-2 gap-0.5 overflow-y-auto overscroll-contain rounded-2xl border border-white/10 bg-elevated p-2 shadow-[0_24px_60px_rgb(0_0_0/0.5)]">
                  {genres.map((genre) => (
                    <Link
                      data-genre-item
                      role="menuitem"
                      key={genre.slug}
                      to={`/manga?genre=${genre.slug}`}
                      onClick={() => setGenreOpen(false)}
                      className="ks-focus flex min-h-12 items-center rounded-lg px-3 text-sm text-muted transition hover:bg-purple/20 hover:text-white"
                    >
                      {genre.name}
                    </Link>
                  ))}
                </div>
              </details>
            </nav>
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1.5">
            <SearchOverlay />
            <Link to="/bookmark" aria-label="Bookmark" className="ks-focus flex h-12 w-12 items-center justify-center rounded-lg text-muted transition hover:bg-white/10 hover:text-white">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M17.593 3.322c1.1.128 1.907 1.077 1.907 2.185V21L12 17.25 4.5 21V5.507c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0 1 11.186 0z" /></svg>
            </Link>
            <Link to="/account" aria-label="Akun" className="ks-focus flex h-12 w-12 items-center justify-center rounded-lg text-muted transition hover:bg-white/10 hover:text-white">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M17.982 18.725A7.488 7.488 0 0 0 12 15.75a7.488 7.488 0 0 0-5.982 2.975m11.963 0a9 9 0 1 0-11.963 0m11.963 0A8.966 8.966 0 0 1 12 21a8.966 8.966 0 0 1-5.982-2.275M15 9.75a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" /></svg>
            </Link>
          </div>
        </div>
      </header>
      {loading && (
        <div className="fixed inset-x-0 top-0 z-[70] h-0.5 overflow-hidden bg-purple/20" role="progressbar" aria-label="Memuat halaman">
          <div className="h-full w-1/3 animate-[ks-loadbar_1s_ease-in-out_infinite] bg-purple" />
        </div>
      )}
      <main className="flex-1" aria-busy={loading}>{children}</main>
      <footer data-site-footer className="mt-8 sm:mt-12 border-t border-border bg-surface">
        <div className="ks-container grid gap-8 py-8 sm:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <p className="font-display text-lg font-extrabold tracking-tight">Kuro<span className="text-muted">Manga</span></p>
            <p className="mt-3 max-w-sm text-sm leading-6 text-muted">Baca manga, manhwa, dan manhua favoritmu dengan nyaman, kapan saja, tanpa ribet.</p>
          </div>
          <nav aria-label="Jelajahi">
            <p className="ks-eyebrow">Jelajahi</p>
            <ul className="mt-2 text-sm text-faint">
              <li><Link className="ks-focus flex min-h-12 items-center rounded transition hover:text-white" to="/">Beranda</Link></li>
              <li><Link className="ks-focus flex min-h-12 items-center rounded transition hover:text-white" to="/manga">Katalog</Link></li>
              <li><Link className="ks-focus flex min-h-12 items-center rounded transition hover:text-white" to="/bookmark">Bookmark</Link></li>
              <li><Link className="ks-focus flex min-h-12 items-center rounded transition hover:text-white" to="/history">Riwayat baca</Link></li>
            </ul>
          </nav>
          <nav aria-label="Informasi">
            <p className="ks-eyebrow">Informasi</p>
            <ul className="mt-2 text-sm text-faint">
              <li><Link className="ks-focus flex min-h-12 items-center rounded transition hover:text-white" to="/contact">Kontak</Link></li>
              <li><Link className="ks-focus flex min-h-12 items-center rounded transition hover:text-white" to="/dmca">DMCA</Link></li>
              <li><Link className="ks-focus flex min-h-12 items-center rounded transition hover:text-white" to="/privacy">Privasi</Link></li>
              <li><Link className="ks-focus flex min-h-12 items-center rounded transition hover:text-white" to="/terms">Ketentuan</Link></li>
            </ul>
          </nav>
        </div>
        <div className="border-t border-white/[0.06]">
          <div className="ks-container flex flex-col gap-1 py-5 text-xs text-faint sm:flex-row sm:justify-between">
            <span>© {new Date().getFullYear()} KuroManga.</span>
            <span>Semua judul dan gambar milik pemilik hak cipta masing-masing.</span>
          </div>
        </div>
      </footer>
      {!isReader && <BottomNav />}
    </div>
  );
}

function NavLink({ to, children }: { to: string; children: React.ReactNode }) {
  return <Link to={to} className="ks-focus relative flex h-full items-center px-3 text-sm font-semibold text-muted transition hover:text-white after:absolute after:inset-x-3 after:bottom-3 after:h-0.5 after:origin-left after:scale-x-0 after:rounded-full after:bg-purple after:transition-transform hover:after:scale-x-100">{children}</Link>;
}

function MobileNavLink({ to, children }: { to: string; children: React.ReactNode }) {
  return <Link to={to} className="ks-focus flex min-h-12 items-center rounded-lg px-3 text-sm text-muted transition hover:bg-purple/20 hover:text-white">{children}</Link>;
}
