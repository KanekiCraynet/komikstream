import type { Route } from "./+types/catchall";

/**
 * Quiet 404 for unmatched multi-segment paths (bot probes, old WP URLs).
 * Without a splat route React Router logs "No route matches URL" as a
 * function error on every probe; a thrown Response is handled by the root
 * ErrorBoundary and logs nothing. Static/dynamic routes outrank the splat,
 * so real pages (including /:chapterId) are unaffected.
 */
function notFound(request: Request): never {
  if (new URL(request.url).pathname.startsWith("/api/")) {
    throw Response.json({ error: "not found" }, { status: 404 });
  }
  throw new Response("Not found", { status: 404 });
}

export function loader({ request }: Route.LoaderArgs) {
  return notFound(request);
}

export function action({ request }: Route.ActionArgs) {
  return notFound(request);
}

// UI route (not resource) so document 404s render the root ErrorBoundary's
// branded page; loader/action always throw, so this never renders.
export default function Catchall() {
  return null;
}
