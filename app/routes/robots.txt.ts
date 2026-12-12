import type { Route } from "./+types/robots.txt";

/**
 * Plain-text robots.txt. Declared as an explicit static route in routes.ts:
 * React Router ranks static segments above the dynamic `:chapterId` route,
 * so /robots.txt is never swallowed by the chapter catch-all (the same
 * holds for /sitemap.xml). Base URL comes from the request origin — no
 * APP_URL dependency.
 */
export async function loader({ request }: Route.LoaderArgs) {
  const origin = new URL(request.url).origin;
  const body = [
    "User-agent: *",
    "Allow: /",
    "Disallow: /api/",
    "Disallow: /account",
    "Disallow: /bookmark",
    "Disallow: /history",
    "Disallow: /search",
    "Disallow: /sign-in",
    "Disallow: /sign-up",
    "",
    `Sitemap: ${origin}/sitemap.xml`,
    "",
  ].join("\n");
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=86400",
    },
  });
}
