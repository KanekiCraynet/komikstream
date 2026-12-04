import type { Route } from "./+types/sitemap.xml";
import { prisma } from "~/lib/db.server";

/**
 * Sitemap: home, /manga, and the 500 most recently updated manga.
 * Explicit static route in routes.ts — it outranks the dynamic
 * `:chapterId` route (static segments beat dynamic ones in React Router
 * matching; declaration order is only a tie-breaker), so /sitemap.xml is
 * never treated as a chapter id.
 */

const MAX_URLS = 500;

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export async function loader({ request }: Route.LoaderArgs) {
  const origin = new URL(request.url).origin;
  const manga = await prisma.komik.findMany({
    select: { slug: true, updatedAt: true },
    orderBy: { updatedAt: "desc" },
    take: MAX_URLS,
  });
  const urls: { loc: string; lastmod?: string }[] = [
    { loc: `${origin}/` },
    { loc: `${origin}/manga` },
    ...manga.map((item) => ({
      loc: `${origin}/manga/${encodeURIComponent(item.slug)}`,
      lastmod: item.updatedAt.toISOString().slice(0, 10),
    })),
  ];
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(
      (entry) =>
        `  <url><loc>${escapeXml(entry.loc)}</loc>${entry.lastmod ? `<lastmod>${entry.lastmod}</lastmod>` : ""}</url>`,
    ),
    "</urlset>",
    "",
  ].join("\n");
  return new Response(body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
