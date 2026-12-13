import {
  isRouteErrorResponse,
  Links,
  Link,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";
import { ClerkProvider } from "@clerk/react-router";
import { Analytics } from "@vercel/analytics/react";

import type { Route } from "./+types/root";
import { clerkEnabled, clerkMiddleware, rootAuthLoader } from "~/lib/auth.server";
import { CLERK_PROXY_PATH, clerkProxyMiddleware } from "~/lib/clerk-proxy.server";
import { clerkLocalization } from "~/lib/clerk-localization";
import { listGenres } from "~/lib/genres.server";
import SiteFrame from "~/components/SiteFrame";
import "./app.css";

// ponytail: cast — @clerk/react-router bundles its own react-router type copy,
// structurally identical to 7.18.1 but nominally different. Remove when Clerk
// peer-deps on react-router >= 7.18.
// Proxy first: /__clerk/* must reach Clerk's Frontend API with
// Clerk-Proxy-Url/Secret-Key headers (see clerk-proxy.server.ts); the old
// vercel.json rewrite 400'd host_invalid. proxyUrl makes the handshake and
// ClerkProvider derive the same /__clerk path.
export const middleware: Route.MiddlewareFunction[] = clerkEnabled
  ? [
      clerkProxyMiddleware() as unknown as Route.MiddlewareFunction,
      clerkMiddleware({
        proxyUrl: CLERK_PROXY_PATH,
      }) as unknown as Route.MiddlewareFunction,
    ]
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
        <Analytics />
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
    <div className="ks-container mx-auto flex min-h-[60vh] w-full flex-col items-center justify-center py-24 text-center">
      <title>{is404 ? "404 — Halaman tidak ditemukan | KuroManga" : "Terjadi kesalahan | KuroManga"}</title>
      <p className="ks-eyebrow">KuroManga</p>
      <h1 className="mt-3 text-center text-5xl font-extrabold tracking-tight">{message}</h1>
      <p className="mt-3 max-w-md text-sm leading-6 text-muted">{details}</p>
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
    </div>
    </SiteFrame>
  );
}
