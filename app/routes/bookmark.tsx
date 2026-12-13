import { useEffect, useState } from "react";
import { Form, Link, redirect } from "react-router";
import type { Route } from "./+types/bookmark";
import { prisma } from "~/lib/db.server";
import { getCurrentUserId } from "~/lib/auth.server";
import { requireSameOrigin } from "~/lib/csrf.server";
import { seoMeta } from "~/lib/seo";
import {
  BOOKMARKS_EVENT,
  clearGuestBookmarks,
  listGuestBookmarks,
  removeGuestBookmark,
  type GuestBookmark,
} from "~/lib/bookmarks";

import { canonicalPageUrl, pageCount, parsePage } from "~/lib/pagination";
import PageButton from "~/components/PageButton";
import { titleFromChapterId } from "~/lib/progress";
import { displayTitle } from "~/lib/title";

const LIMIT = 20;

export function headers() {
  return { "Cache-Control": "private, no-store" };
}

export function meta() {
  return seoMeta({ title: "Bookmark — KuroManga", noindex: true });
}

export async function loader(args: Route.LoaderArgs) {
  const userId = await getCurrentUserId(args);
  if (!userId) {
    const canonical = canonicalPageUrl(new URL(args.request.url), "page", 0);
    if (canonical) throw redirect(canonical);
    return { items: [], total: 0, page: 1, guest: true };
  }
  const where = { userId, contentType: "komik" };
  const total = await prisma.bookmark.count({ where });
  const canonical = canonicalPageUrl(new URL(args.request.url), "page", pageCount(total, LIMIT));
  if (canonical) throw redirect(canonical);
  const page = parsePage(new URL(args.request.url).searchParams.get("page"), pageCount(total, LIMIT));
  const items = await prisma.bookmark.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * LIMIT,
    take: LIMIT,
  });
  return { items, total, page, guest: false };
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
  const { items, total, page, guest } = loaderData;
  // Local bookmarks (guest toggle on cards/detail) live in localStorage.
  // Signed-in users see them merged with their DB bookmarks, deduped by slug.
  const [local, setLocal] = useState<GuestBookmark[] | null>(null);
  useEffect(() => {
    const sync = () => setLocal(listGuestBookmarks());
    sync();
    window.addEventListener(BOOKMARKS_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(BOOKMARKS_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const dbSlugs = new Set(items.map((b) => b.contentId));
  const localOnly = (local ?? []).filter((b) => !dbSlugs.has(b.slug));
  const shownTotal = total + localOnly.length;

  return (
    <div className="ks-container max-w-3xl py-10">
      <div className="mb-5 flex items-center justify-between">
        <h1 className="ks-h2">Bookmark{shownTotal ? ` (${shownTotal})` : ""}</h1>
        {!!localOnly.length && (
          <button type="button" className="ks-focus min-h-12 rounded-full px-3 text-sm text-red-400 hover:text-red-300"
            onClick={() => clearGuestBookmarks()}>
            {items.length ? "Hapus dari perangkat" : "Hapus semua"}
          </button>
        )}
      </div>

      {local === null && items.length === 0 ? (
        <p className="text-muted" aria-busy="true">Memuat bookmark…</p>
      ) : shownTotal === 0 ? (
        <div className="rounded-2xl border border-border bg-surface px-6 py-14 text-center">
          <p className="text-muted">Belum ada bookmark. Simpan judul favoritmu dari katalog{guest ? " — bookmark tamu tersimpan di perangkat ini" : ""}.</p>
          <Link to="/manga" className="ks-focus ks-btn-primary mt-6">Jelajahi katalog</Link>
        </div>
      ) : (
        <>
          <div className="space-y-2">
            {localOnly.map((b) => (
              <div key={b.slug} className="flex min-h-14 items-center justify-between rounded-xl border border-white/[0.08] bg-surface px-4 py-2">
                <Link to={`/manga/${b.slug}`} className="ks-focus flex min-h-12 min-w-0 items-center gap-3 rounded font-medium text-muted transition hover:text-purple-soft">
                  {b.cover
                    ? <img referrerPolicy="no-referrer" src={b.cover} alt="" width={36} height={48} className="h-12 w-9 shrink-0 rounded bg-white/[0.07] object-cover" loading="lazy" />
                    : <span className="h-12 w-9 shrink-0 rounded bg-white/[0.07]" aria-hidden="true" />}
                  <span className="min-w-0">
                    <span className="block truncate">{displayTitle(b.title)}</span>
                    <span className="block text-xs font-normal text-faint">
                      {[b.chapterLabel, b.addedAt ? new Date(b.addedAt).toLocaleDateString("id", { day: "numeric", month: "short", year: "numeric" }) : null].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                </Link>
                <button type="button" aria-label={`Hapus bookmark ${b.title}`}
                  className="ks-focus ml-2 inline-flex min-h-12 shrink-0 items-center rounded-full px-3 text-sm font-semibold text-red-300 transition hover:bg-red-500/10"
                  onClick={() => removeGuestBookmark(b.slug)}>
                  Hapus
                </button>
              </div>
            ))}
            {items.map((b) => (
              <div
                key={b.id}
                className="flex min-h-14 items-center justify-between rounded-xl border border-white/[0.08] bg-surface px-4 py-2"
              >
                <Link
                  to={`/komik/${b.contentId}`}
                  className="ks-focus flex min-h-12 min-w-0 items-center truncate rounded font-medium text-muted transition hover:text-purple-soft"
                >
                  {titleFromChapterId(b.contentId)}
                </Link>
                <Form method="post">
                  <input type="hidden" name="contentId" value={b.contentId} />
                  <button
                    aria-label={`Hapus bookmark ${b.contentId}`}
                    className="ks-focus ml-2 inline-flex min-h-12 shrink-0 items-center rounded-full px-3 text-sm font-semibold text-red-300 transition hover:bg-red-500/10"
                  >
                    Hapus
                  </button>
                </Form>
              </div>
            ))}
          </div>
          {total > LIMIT && (
            <nav className="flex items-center gap-2 justify-center mt-4" aria-label="Navigasi halaman bookmark">
        <PageButton to={page <= 2 ? "?" : `?page=${page - 1}`} disabled={page <= 1} label={page > 1 ? `Halaman sebelumnya, halaman ${page - 1}` : "Halaman sebelumnya"}>Sebelumnya</PageButton>
        <span className="text-sm text-muted" aria-current="page">Halaman {page} dari {Math.max(1, Math.ceil(total / LIMIT))}</span>
        <PageButton to={`?page=${page + 1}`} disabled={page * LIMIT >= total} label={page * LIMIT < total ? `Halaman berikutnya, halaman ${page + 1}` : "Halaman berikutnya"}>Berikutnya</PageButton>
      </nav>
          )}
        </>
      )}
    </div>
  );
}
