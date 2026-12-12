import { useEffect, useState } from "react";
import {
  isRouteErrorResponse,
  useLocation,
  Links,
  Link,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useNavigation,
} from "react-router";
import { ClerkProvider } from "@clerk/react-router";

import type { Route } from "./+types/root";
import { clerkEnabled, clerkMiddleware, rootAuthLoader } from "~/lib/auth.server";
import { clerkLocalization } from "~/lib/clerk-localization";
import { listGenres } from "~/lib/genres.server";
import type { GenreItem } from "~/lib/manga-types";
import "./app.css";

// ponytail: cast — @clerk/react-router bundles its own react-router type copy,
// structurally identical to 7.18.1 but nominally different. Remove when Clerk
// peer-deps on react-router >= 7.18.
export const middleware: Route.MiddlewareFunction[] = clerkEnabled
  ? [clerkMiddleware() as unknown as Route.MiddlewareFunction]
  : [];

export async function loader(args: Route.LoaderArgs) {
  const genres = await listGenres();
  if (!clerkEnabled) return { genres, auth: null, clerkProvider: false };
  try {
    const auth = await rootAuthLoader(args);
    return { genres, auth, clerkProvider: true };
  } catch (error) {
    console.error("root: clerk auth loader failed, serving as guest", error);
    return { genres, auth: null, clerkProvider: false };
  }
}

export const links: Route.LinksFunction = () => [
  { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap",
  },
];

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#0e0e16" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App({ loaderData }: Route.ComponentProps) {
  const { genres, auth, clerkProvider } = loaderData;
  // auth null ⇒ Clerk disabled (see loader) — decided server-side so the
  // client bundle never imports auth.server.
  if (!clerkProvider || !auth) return <SiteFrame genres={genres}><Outlet /></SiteFrame>;
  return (
    <ClerkProvider
      loaderData={auth}
      localization={clerkLocalization}
      appearance={{ variables: { colorPrimary: "#9333ea" } }}
    >
      <SiteFrame genres={genres}><Outlet /></SiteFrame>
    </ClerkProvider>
  );
}

function SiteFrame({ genres, children }: { genres: GenreItem[]; children: React.ReactNode }) {
  const navigation = useNavigation();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [genreOpen, setGenreOpen] = useState(false);
  // <details> survives client navigation; close both menus on route change.
  useEffect(() => { setMenuOpen(false); setGenreOpen(false); }, [location.pathname, location.search]);
  // Escape closes the genre dropdown / mobile menu (search has its own).
  useEffect(() => {
    if (!genreOpen && !menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setGenreOpen(false); setMenuOpen(false); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [genreOpen, menuOpen]);
  const loading = navigation.state !== "idle";
  return (
    <div className="flex min-h-screen flex-col bg-ink pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
      <header className="sticky top-0 z-50 border-b border-border bg-ink shadow-[0_2px_16px_rgb(0_0_0/0.35)]">
        <div className="ks-container flex h-16 items-center">
          <div className="flex h-full items-center gap-4">
            <details className="group relative md:hidden" open={menuOpen} onToggle={(e) => setMenuOpen(e.currentTarget.open)}>
              <summary className="ks-focus flex h-11 w-11 cursor-pointer list-none items-center justify-center rounded-lg text-white transition hover:bg-white/10 [&::-webkit-details-marker]:hidden" aria-label="Buka menu navigasi">
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h10" /></svg>
              </summary>
              <nav onClick={() => setMenuOpen(false)} className="absolute left-0 top-full mt-1 max-h-[80vh] w-56 overflow-y-auto rounded-2xl border border-white/10 bg-elevated p-2 shadow-[0_24px_60px_rgb(0_0_0/0.5)]" aria-label="Navigasi seluler">
                <MobileNavLink to="/">Beranda</MobileNavLink>
                <MobileNavLink to="/manga">Katalog</MobileNavLink>
                <div className="px-3 pb-1 pt-2.5 text-xs font-semibold uppercase tracking-wider text-white/40">Genre</div>
                {genres.map((genre) => (
                  <MobileNavLink key={genre.slug} to={`/manga?genre=${genre.slug}`}>{genre.name}</MobileNavLink>
                ))}
              </nav>
            </details>

            <Link to="/" className="ks-focus flex shrink-0 items-center gap-2.5 rounded-xl" aria-label="Beranda KuroManga">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-purple font-display text-lg font-extrabold text-white" aria-hidden="true">K</span>
              <span className="font-display text-[17px] font-extrabold tracking-tight">Kuro<span className="text-purple-soft">Manga</span></span>
            </Link>

            <nav className="hidden h-full items-center text-sm md:flex" aria-label="Navigasi utama">
              <NavLink to="/">Beranda</NavLink>
              <NavLink to="/manga">Katalog</NavLink>
              <details className="group relative h-full" open={genreOpen} onToggle={(e) => setGenreOpen(e.currentTarget.open)}>
                <summary className="ks-focus flex h-full cursor-pointer list-none items-center gap-1 px-3 text-sm font-semibold text-white/85 transition hover:text-white [&::-webkit-details-marker]:hidden" aria-label="Daftar genre" aria-expanded={genreOpen}>
                  Genre
                  <svg className="h-3.5 w-3.5 transition-transform group-open:rotate-180" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" /></svg>
                </summary>
                <div className="absolute right-0 top-full z-50 mt-1 grid max-h-[70vh] w-64 grid-cols-2 gap-0.5 overflow-y-auto rounded-2xl border border-white/10 bg-elevated p-2 shadow-[0_24px_60px_rgb(0_0_0/0.5)]">
                  {genres.map((genre) => (
                    <Link
                      key={genre.slug}
                      to={`/manga?genre=${genre.slug}`}
                      onClick={() => setGenreOpen(false)}
                      className="ks-focus rounded-lg px-3 py-2 text-sm text-white/80 transition hover:bg-purple/20 hover:text-white"
                    >
                      {genre.name}
                    </Link>
                  ))}
                </div>
              </details>
            </nav>
          </div>

          <div className="ml-auto flex items-center gap-1.5">
            <SearchOverlay />
            <Link to="/bookmark" aria-label="Bookmark" className="ks-focus flex h-11 w-11 items-center justify-center rounded-lg text-white/75 transition hover:bg-white/10 hover:text-white">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M17.593 3.322c1.1.128 1.907 1.077 1.907 2.185V21L12 17.25 4.5 21V5.507c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0 1 11.186 0z" /></svg>
            </Link>
            <Link to="/account" aria-label="Akun" className="ks-focus flex h-11 w-11 items-center justify-center rounded-lg text-white/75 transition hover:bg-white/10 hover:text-white">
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
      <footer className="mt-24 border-t border-border bg-surface">
        <div className="ks-container grid gap-10 py-12 sm:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <p className="font-display text-lg font-extrabold tracking-tight">Kuro<span className="text-white/75">Manga</span></p>
            <p className="mt-3 max-w-sm text-sm leading-6 text-muted">Baca manga, manhwa, dan manhua favoritmu dengan nyaman, kapan saja, tanpa ribet.</p>
          </div>
          <nav aria-label="Jelajahi">
            <p className="ks-eyebrow">Jelajahi</p>
            <ul className="mt-2 text-sm text-white/60">
              <li><Link className="ks-focus flex min-h-11 items-center rounded transition hover:text-white" to="/">Beranda</Link></li>
              <li><Link className="ks-focus flex min-h-11 items-center rounded transition hover:text-white" to="/manga">Katalog</Link></li>
              <li><Link className="ks-focus flex min-h-11 items-center rounded transition hover:text-white" to="/bookmark">Bookmark</Link></li>
              <li><Link className="ks-focus flex min-h-11 items-center rounded transition hover:text-white" to="/history">Riwayat baca</Link></li>
            </ul>
          </nav>
          <nav aria-label="Informasi">
            <p className="ks-eyebrow">Informasi</p>
            <ul className="mt-2 text-sm text-white/60">
              <li><Link className="ks-focus flex min-h-11 items-center rounded transition hover:text-white" to="/contact">Kontak</Link></li>
              <li><Link className="ks-focus flex min-h-11 items-center rounded transition hover:text-white" to="/dmca">DMCA</Link></li>
              <li><Link className="ks-focus flex min-h-11 items-center rounded transition hover:text-white" to="/privacy">Privasi</Link></li>
              <li><Link className="ks-focus flex min-h-11 items-center rounded transition hover:text-white" to="/terms">Ketentuan</Link></li>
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
      <BottomNav />
    </div>
  );
}

const BOTTOM_NAV = [
  { to: "/", label: "Beranda", icon: "M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z" },
  { to: "/manga", label: "Katalog", icon: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" },
  { to: "/search", label: "Cari", icon: "M11 4a7 7 0 1 0 4.9 12.3L21 21.4 19.6 22.8l-5.1-5.1A7 7 0 0 1 11 4z" },
  { to: "/bookmark", label: "Bookmark", icon: "M7 3h10a1 1 0 0 1 1 1v17l-6-4-6 4V4a1 1 0 0 1 1-1z" },
  { to: "/account", label: "Akun", icon: "M12 12a5 5 0 1 0-5-5 5 5 0 0 0 5 5zm0 2c-4.4 0-8 2.2-8 5v1h16v-1c0-2.8-3.6-5-8-5z" },
] as const;

/** Thumb-reach navigation on phones; hidden on desktop and in the reader
 *  (chapter paths are /<slug>-chapter-<n> or /chapter/<id>), where the
 *  reader's own bottom bar owns that space. */
function BottomNav() {
  const { pathname } = useLocation();
  if (pathname.startsWith("/chapter/") || pathname.includes("-chapter-")) return null;
  return (
    <nav aria-label="Navigasi bawah" className="ks-safe-b fixed inset-x-0 bottom-0 z-50 border-t border-white/[0.08] bg-ink/95 backdrop-blur-xl md:hidden">
      <div className="grid h-16 grid-cols-5">
        {BOTTOM_NAV.map(({ to, label, icon }) => {
          const active = to === "/" ? pathname === "/" : pathname.startsWith(to);
          return (
            <Link key={to} to={to} aria-current={active ? "page" : undefined}
              className={`ks-focus flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${active ? "text-purple-soft" : "text-white/55 active:text-white"}`}>
              <svg className="h-5 w-5 fill-current" viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

type Suggestion = { slug: string; title: string; cover?: string };
function SearchOverlay() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [searched, setSearched] = useState(false);
  const location = useLocation();
  useEffect(() => { setOpen(false); }, [location.pathname, location.search]);
  useEffect(() => {
    if (!open || query.trim().length < 2) { setSuggestions([]); setSearched(false); return; }
    setSearched(false);
    const t = setTimeout(() => {
      fetch(`/api/search-suggest?q=${encodeURIComponent(query.trim())}`)
        .then((r) => (r.ok ? r.json() : []))
        .then((rows) => { setSuggestions(Array.isArray(rows) ? rows : []); setSearched(true); })
        .catch(() => { setSuggestions([]); setSearched(true); });
    }, 200);
    return () => clearTimeout(t);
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
        className="ks-focus flex h-11 w-11 items-center gap-2.5 rounded-lg border border-border bg-surface px-3.5 text-left text-sm text-white/60 transition hover:border-soft hover:text-white sm:w-56"
      >
        <svg className="h-4.5 w-4.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><circle cx="11" cy="11" r="7" /><path strokeLinecap="round" d="m20 20-3.5-3.5" /></svg>
        <span className="hidden sm:inline">Cari manga…</span>
        <kbd className="ml-auto hidden rounded border border-white/15 px-1.5 py-0.5 text-[10px] text-white/40 sm:inline">Ctrl K</kbd>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[60] flex items-start justify-center bg-black/70 px-4 pt-24 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Cari manga"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target) setOpen(false);
          }}
        >
          <div className="w-full max-w-xl rounded-2xl border border-white/10 bg-elevated p-2.5 shadow-[0_32px_80px_rgb(0_0_0/0.6)]">
          <form action="/search" method="get" className="flex items-center gap-2">
            <input
              autoFocus
              required
              type="search"
              name="q"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari manga…"
              className="ks-focus min-h-11 min-w-0 flex-1 rounded-xl bg-ink px-4 text-base text-white placeholder:text-white/35"
            />
            <button type="submit" aria-label="Cari" className="ks-focus flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-purple text-white transition hover:bg-purple-hover">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><circle cx="11" cy="11" r="7" /><path strokeLinecap="round" d="m20 20-3.5-3.5" /></svg>
            </button>
            <button type="button" aria-label="Tutup pencarian" onClick={() => setOpen(false)} className="ks-focus flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-xl text-white/60 hover:bg-white/10 hover:text-white">
              <span aria-hidden="true">×</span>
            </button>
          </form>
          {searched && suggestions.length === 0 && (
            <div className="px-4 py-8 text-center">
              <p className="text-sm text-white/55">Tidak ada hasil untuk “{query.trim()}”.</p>
              <p className="mt-1 text-xs text-white/35">Coba kata kunci lain, atau jelajahi katalog.</p>
              <Link to="/manga" onClick={() => setOpen(false)} className="ks-focus ks-btn-primary mt-4">Jelajahi katalog</Link>
            </div>
          )}
          {suggestions.length > 0 && (
            <ul className="mt-2 divide-y divide-white/[0.06]" aria-label="Saran pencarian">
              {suggestions.map((s) => (
                <li key={s.slug}>
                  <Link to={`/manga/${s.slug}`} onClick={() => setOpen(false)} className="ks-focus flex min-h-11 items-center gap-3 rounded-lg px-2 py-1.5 transition hover:bg-white/[0.06]">
                    {s.cover ? <img referrerPolicy="no-referrer" src={s.cover} alt="" width={32} height={44} className="h-11 w-8 shrink-0 rounded bg-white/[0.08] object-cover" /> : <span className="h-11 w-8 shrink-0 rounded bg-white/[0.08]" aria-hidden="true" />}
                    <span className="truncate text-sm font-semibold text-white/90">{s.title}</span>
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

function NavLink({ to, children }: { to: string; children: React.ReactNode }) {
  return <Link to={to} className="ks-focus relative flex h-full items-center px-3 text-sm font-semibold text-white/85 transition hover:text-white after:absolute after:inset-x-3 after:bottom-3 after:h-0.5 after:origin-left after:scale-x-0 after:rounded-full after:bg-purple after:transition-transform hover:after:scale-x-100">{children}</Link>;
}

function MobileNavLink({ to, children }: { to: string; children: React.ReactNode }) {
  return <Link to={to} className="ks-focus flex min-h-11 items-center rounded-lg px-3 text-sm text-white/80 transition hover:bg-purple/20 hover:text-white">{children}</Link>;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = "Terjadi kesalahan";
  let details = "Ada yang tidak beres di sisi kami. Coba muat ulang halaman ini.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "404" : "Terjadi kesalahan";
    details =
      error.status === 404
        ? "Halaman yang kamu cari tidak ditemukan. Mungkin sudah dipindah atau slug-nya berubah."
        : details;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  const is404 = isRouteErrorResponse(error) && error.status === 404;
  return (
    <SiteFrame genres={[]}>
    <main className="ks-container mx-auto flex min-h-[60vh] w-full flex-col items-center justify-center py-24 text-center">
      <title>{is404 ? "404 — Halaman tidak ditemukan | KuroManga" : "Terjadi kesalahan | KuroManga"}</title>
      <p className="ks-eyebrow">KuroManga</p>
      <h1 className="mt-3 text-center text-6xl font-extrabold tracking-tight">{message}</h1>
      <p className="mt-3 max-w-md text-sm leading-6 text-white/50">{details}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link to="/" className="ks-focus ks-btn-primary">Kembali ke beranda</Link>
        <Link to="/manga" className="ks-focus ks-btn-ghost">Jelajahi katalog</Link>
        <Link to="/search" className="ks-focus ks-btn-ghost">Cari manga</Link>
      </div>
      {stack && (
        <pre className="w-full p-4 overflow-x-auto text-left">
          <code>{stack}</code>
        </pre>
      )}
    </main>
    </SiteFrame>
  );
}
