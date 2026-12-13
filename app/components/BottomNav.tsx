import { Link, useLocation } from "react-router";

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
export default function BottomNav() {
  const { pathname } = useLocation();
  if (pathname.startsWith("/chapter/") || pathname.includes("-chapter-")) return null;
  return (
    <nav aria-label="Navigasi bawah" className="ks-safe-b fixed inset-x-0 bottom-0 z-50 border-t border-white/[0.08] bg-ink/95 shadow-[0_-8px_24px_rgb(0_0_0/0.35)] backdrop-blur-xl md:hidden">
      <div className="mx-auto grid h-16 max-w-md grid-cols-5 px-1">
        {BOTTOM_NAV.map(({ to, label, icon }) => {
          const active = to === "/" ? pathname === "/" : pathname.startsWith(to);
          return (
            <Link key={to} to={to} aria-current={active ? "page" : undefined}
              className={`ks-focus relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-micro font-semibold leading-4 transition ${active ? "text-white before:absolute before:inset-x-3 before:top-1 before:h-0.5 before:rounded-full before:bg-purple" : "text-muted active:bg-white/[0.06] active:text-white"}`}>
              <svg className="h-5 w-5 fill-current" viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
