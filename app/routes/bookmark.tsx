import { Form, Link } from "react-router";
import type { Route } from "./+types/bookmark";
import { prisma } from "~/lib/db.server";
import { getCurrentUserId } from "~/lib/auth.server";
import { requireSameOrigin } from "~/lib/csrf.server";
import { seoMeta } from "~/lib/seo";

const LIMIT = 20;

export function headers() {
  return { "Cache-Control": "private, no-store" };
}

export function meta() {
  return seoMeta({ title: "Bookmark — KuroManga", noindex: true });
}

export async function loader(args: Route.LoaderArgs) {
  const userId = await getCurrentUserId(args);
  if (!userId) return { items: [], total: 0, page: 1 };
  const page = Math.min(1000, Math.max(1, Math.floor(Number(new URL(args.request.url).searchParams.get("page")) || 1)));
  const where = { userId, contentType: "komik" };
  const [items, total] = await Promise.all([
    prisma.bookmark.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * LIMIT,
      take: LIMIT,
    }),
    prisma.bookmark.count({ where }),
  ]);
  return { items, total, page };
}

export async function action(args: Route.ActionArgs) {
  const originError = requireSameOrigin(args.request);
  if (originError) return originError;
  const userId = await getCurrentUserId(args);
  if (!userId) return { ok: false };
  const form = await args.request.formData();
  const contentId = String(form.get("contentId") ?? "");
  if (!contentId) return { ok: false };
  await prisma.bookmark.deleteMany({
    where: { userId, contentId, contentType: "komik" },
  });
  return { ok: true };
}

export default function BookmarkPage({ loaderData }: Route.ComponentProps) {
  const { items, total, page } = loaderData;

  if (items.length === 0) {
    return (
      <main className="ks-container max-w-3xl py-10">
        <h1 className="ks-h2 mb-5">Bookmark</h1>
        <div className="rounded-2xl border border-border bg-surface px-6 py-14 text-center">
          <p className="text-muted">Belum ada bookmark. Simpan judul favoritmu dari katalog.</p>
          <Link to="/manga" className="ks-focus ks-btn-primary mt-6">Jelajahi katalog</Link>
        </div>
      </main>
    );
  }

  return (
    <main className="ks-container max-w-3xl py-10">
      <h1 className="ks-h2 mb-5">Bookmark ({total})</h1>
      <div className="space-y-2">
        {items.map((b) => (
          <div
            key={b.id}
            className="flex min-h-14 items-center justify-between rounded-xl border border-white/[0.08] bg-surface px-4 py-2"
          >
            <Link
              to={`/komik/${b.contentId}`}
              className="ks-focus flex min-h-11 min-w-0 items-center truncate rounded font-medium text-white/85 transition hover:text-purple-soft"
            >
              {b.contentId}
            </Link>
            <Form method="post">
              <input type="hidden" name="contentId" value={b.contentId} />
              <button
                aria-label={`Remove bookmark ${b.contentId}`}
                className="ks-focus ml-2 inline-flex min-h-11 shrink-0 items-center rounded-full px-3 text-sm font-semibold text-red-300 transition hover:bg-red-500/10"
              >
                Remove
              </button>
            </Form>
          </div>
        ))}
      </div>
      <div className="flex gap-2 justify-center mt-4">
        <Link
          to={`?page=${page - 1}`}
          aria-disabled={page <= 1}
          className={`ks-focus ks-page-btn ${page <= 1 ? "pointer-events-none opacity-40" : ""}`}
        >
          Sebelumnya
        </Link>
        <Link
          to={`?page=${page + 1}`}
          aria-disabled={page * LIMIT >= total}
          className={`ks-focus ks-page-btn ${page * LIMIT >= total ? "pointer-events-none opacity-40" : ""}`}
        >
          Berikutnya
        </Link>
      </div>
    </main>
  );
}
