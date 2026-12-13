import { useEffect, useState } from "react";
import { Form, Link, redirect } from "react-router";
import type { Route } from "./+types/history";
import { prisma } from "~/lib/db.server";
import { getCurrentUserId } from "~/lib/auth.server";
import { requireSameOrigin } from "~/lib/csrf.server";
import { seoMeta } from "~/lib/seo";
import { clearGuestHistory, listGuestHistory, mergeCanonicalHistory, removeGuestHistory, restoreGuestHistory, seriesSlugFromChapterId, titleFromChapterId, type GuestProgress } from "~/lib/progress";
import { fetchCanonicalHistory, upsertHistory } from "~/lib/actions/history";
import { canonicalChapterKey, chapterLabel } from "~/lib/chapter-label";
import { enrichHistory } from "~/lib/history.server";
import { displayTitle } from "~/lib/title";
import { ReadingProgressBar, progressText } from "~/components/ContinueReading";
import { formatCountId } from "~/lib/format";

import { canonicalPageUrl, pageCount, parsePage } from "~/lib/pagination";
import PageButton from "~/components/PageButton";

const LIMIT = 20;

export function headers() {
  return { "Cache-Control": "private, no-store" };
}

export function meta() {
  return seoMeta({ title: "Riwayat Baca — KuroManga", noindex: true });
}

export async function loader(args: Route.LoaderArgs) {
  const userId = await getCurrentUserId(args);
  if (!userId) {
    const canonical = canonicalPageUrl(new URL(args.request.url), "page", 0);
    if (canonical) throw redirect(canonical);
    return { items: [], total: 0, page: 1, guest: true };
  }
  const where = { userId, contentType: "komik" };
  // Dedupe slug variants before counting/paginating so total, pages
  // and rows agree (one chapter = one history entry, newest wins).
  const rows = await prisma.history.findMany({
    where, orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
  });
  const seen = new Set<string>();
  const deduped = rows.filter((h) => {
    const key = canonicalChapterKey(h.contentId);
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
  const total = deduped.length;
  const canonical = canonicalPageUrl(new URL(args.request.url), "page", pageCount(total, LIMIT));
  if (canonical) throw redirect(canonical);
  const page = parsePage(new URL(args.request.url).searchParams.get("page"), pageCount(total, LIMIT));
  const items = deduped.slice((page - 1) * LIMIT, page * LIMIT);
  const enrichedMap = await enrichHistory(items.map((h) => h.contentId));
  const enriched = items.map((h) => {
    const e = enrichedMap.get(h.contentId);
    return { ...h, contentId: e?.chapterId ?? h.contentId,
      title: e?.title ?? titleFromChapterId(h.contentId),
      detailHref: e?.detailHref ?? null, totalPages: e?.totalPages };
  });
  return { items: enriched, total, page, guest: false };
}

export async function action(args: Route.ActionArgs) {
  const originError = requireSameOrigin(args.request);
  if (originError) return originError;
  const userId = await getCurrentUserId(args);
  if (!userId) return { ok: false };
  const form = await args.request.formData();
  const intent = String(form.get("intent") ?? "");
  if (intent === "clear") {
    await prisma.history.deleteMany({ where: { userId } });
    return { ok: true };
  }
  const contentId = String(form.get("contentId") ?? "");
  if (!contentId) return { ok: false };
  const variants = (await prisma.history.findMany({
    where: { userId, contentType: "komik" }, select: { contentId: true },
  })).map((r) => r.contentId)
    .filter((id) => canonicalChapterKey(id) === canonicalChapterKey(contentId));
  await prisma.history.deleteMany({
    where: { userId, contentType: "komik", contentId: { in: variants.length ? variants : [contentId] } },
  });
  return { ok: true };
}

export default function HistoryPage({ loaderData }: Route.ComponentProps) {
  const { items, total, page, guest } = loaderData;
  // Guests: history lives in localStorage (recorded by the reader).
  const [guestItems, setGuestItems] = useState<GuestProgress[] | null>(null);
  const [undo, setUndo] = useState<GuestProgress[] | null>(null);
  const [authUndo, setAuthUndo] = useState<{ contentId: string; lastPage: number } | null>(null);
  useEffect(() => {
    if (!guest) return;
    const local = listGuestHistory();
    setGuestItems(local);
    let cancelled = false;
    fetchCanonicalHistory(local)
      .then((canonical) => { if (!cancelled) setGuestItems((prev) => prev ? mergeCanonicalHistory(prev, canonical) : prev); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [guest]);
  const undoBanner = undo?.length ? (
    <div role="status" className="mb-4 flex min-h-12 items-center justify-between gap-3 rounded-xl border border-white/10 bg-surface px-4">
      <span className="text-sm text-muted">Riwayat dihapus.</span>
      <button type="button" className="ks-focus min-h-12 rounded-full px-3 text-sm font-bold text-purple-soft hover:text-white"
        onClick={() => { restoreGuestHistory(undo); setUndo(null); setGuestItems(listGuestHistory()); }}>Urungkan</button>
    </div>
  ) : authUndo ? (
    <div role="status" className="mb-4 flex min-h-12 items-center justify-between gap-3 rounded-xl border border-white/10 bg-surface px-4">
      <span className="text-sm text-muted">Riwayat dihapus.</span>
      <button type="button" className="ks-focus min-h-12 rounded-full px-3 text-sm font-bold text-purple-soft hover:text-white"
        onClick={() => { void upsertHistory(authUndo.contentId, authUndo.lastPage).then(() => window.location.reload()).catch(() => {}); }}>Urungkan</button>
    </div>
  ) : null;

  if (guest) {
    return (
      <div className="ks-container max-w-3xl py-10">
        <div className="mb-4 flex items-center justify-between">
          <h1 className="ks-h2">Riwayat baca{guestItems?.length ? ` (${formatCountId(guestItems.length)})` : ""}</h1>
          {!!guestItems?.length && (
            <button type="button" className="ks-focus min-h-12 rounded-full px-3 text-sm text-red-400 hover:text-red-300"
              onClick={() => { setUndo(guestItems ?? []); clearGuestHistory(); setGuestItems([]); }}>
              Hapus semua
            </button>
          )}
        </div>
        {undoBanner}
        {guestItems === null ? (
          <p className="text-muted" aria-busy="true">Memuat riwayat…</p>
        ) : guestItems.length === 0 ? (
          <div className="rounded-2xl border border-border bg-surface px-6 py-14 text-center">
            <p className="text-muted">Belum ada riwayat baca. Chapter yang kamu baca akan muncul di sini.</p>
            <Link to="/manga" className="ks-focus ks-btn-primary mt-6">Jelajahi katalog</Link>
          </div>
        ) : (
          <div className="space-y-2">
            {guestItems.map((h) => (
              <div key={h.chapterId} className="flex min-h-14 items-center justify-between rounded-xl border border-white/[0.08] bg-surface px-4 py-2">
                <Link to={`/${h.chapterId}`} className="ks-focus flex min-h-12 min-w-0 flex-1 flex-col justify-center rounded font-medium text-muted transition hover:text-purple-soft">
                  <span className="truncate">{displayTitle(h.title) || h.chapterId.replace(/-chapter-[\d.]+$/i, "").replace(/-/g, " ")}</span>
                  <span className="text-xs font-normal text-faint">{h.chapterLabel ?? chapterLabel(h.chapterId)} · {progressText(h.page, h.totalPages)} · <time dateTime={h.updatedAt}>{new Date(h.updatedAt).toLocaleDateString("id", { day: "numeric", month: "short", year: "numeric" })}</time></span>
                  <ReadingProgressBar page={h.page} totalPages={h.totalPages} />
                </Link>
                {h.detailHref && (
                  <Link to={h.detailHref} aria-label={`Detail ${h.title ?? h.chapterId}`}
                    className="ks-focus ml-2 inline-flex min-h-12 shrink-0 items-center rounded-full px-3 text-sm font-semibold text-faint transition hover:bg-white/10 hover:text-white">
                    Detail
                  </Link>
                )}
                <button type="button" aria-label={`Hapus riwayat ${h.title ?? h.chapterId}`}
                  className="ks-focus ml-2 inline-flex min-h-12 shrink-0 items-center rounded-full px-3 text-sm font-semibold text-red-300 transition hover:bg-red-500/10"
                  onClick={() => { setUndo([h]); removeGuestHistory(h.chapterId); setGuestItems(listGuestHistory()); }}>
                  Hapus
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="ks-container max-w-3xl py-10">
        <h1 className="ks-h2 mb-5">Riwayat baca</h1>
        <div className="rounded-2xl border border-border bg-surface px-6 py-14 text-center">
          <p className="text-muted">Belum ada riwayat baca. Chapter yang kamu baca akan muncul di sini.</p>
          <Link to="/manga" className="ks-focus ks-btn-primary mt-6">Jelajahi katalog</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="ks-container max-w-3xl py-10">
      <div className="flex items-center justify-between mb-4">
        <h1 className="ks-h2">Riwayat baca ({formatCountId(total)})</h1>
        <Form method="post" onSubmit={(e) => { if (!window.confirm("Hapus semua riwayat baca?")) e.preventDefault(); }}>
          <input type="hidden" name="intent" value="clear" />
          <button className="ks-focus min-h-12 rounded-full px-3 text-sm text-red-400 hover:text-red-300">
            Hapus semua
          </button>
        </Form>
      </div>
      {undoBanner}
      <div className="space-y-2">
        {items.map((h) => (
          <div
            key={h.id}
            className="flex min-h-14 items-center justify-between rounded-xl border border-white/[0.08] bg-surface px-4 py-2"
          >
            <Link
              to={`/${h.contentId}`}
              className="ks-focus flex min-h-12 min-w-0 flex-1 flex-col justify-center rounded font-medium text-muted transition hover:text-purple-soft"
            >
              <span className="truncate">{displayTitle(h.title) || h.contentId.replace(/-chapter-[\d.]+$/i, "").replace(/-/g, " ")}</span>
              <span className="text-xs font-normal text-faint">
                {chapterLabel(h.contentId)} · {progressText(h.lastPage, h.totalPages)} ·{" "}
                {/* Date renders in the reader's timezone/locale, which
                    the server cannot know: suppress only this node. */}
                <time dateTime={new Date(h.updatedAt).toISOString()} suppressHydrationWarning>
                  {new Date(h.updatedAt).toLocaleDateString("id", { day: "numeric", month: "short", year: "numeric" })}
                </time>
              </span>
              <ReadingProgressBar page={h.lastPage} totalPages={h.totalPages} />
            </Link>
            {h.detailHref && (
              <Link to={h.detailHref} aria-label={`Detail ${h.title ?? h.contentId}`}
                className="ks-focus ml-2 inline-flex min-h-12 shrink-0 items-center rounded-full px-3 text-sm font-semibold text-faint transition hover:bg-white/10 hover:text-white">
                Detail
              </Link>
            )}
            <Form method="post" onSubmit={() => setAuthUndo({ contentId: h.contentId, lastPage: h.lastPage })}>
              <input type="hidden" name="contentId" value={h.contentId} />
              <button
                aria-label={`Hapus riwayat ${h.title ?? h.contentId}`}
                className="ks-focus ml-2 inline-flex min-h-12 shrink-0 items-center rounded-full px-3 text-sm font-semibold text-red-300 transition hover:bg-red-500/10"
              >
                Hapus
              </button>
            </Form>
          </div>
        ))}
      </div>
      <nav className="flex items-center gap-2 justify-center mt-4" aria-label="Navigasi halaman riwayat">
        <PageButton to={page <= 2 ? "?" : `?page=${page - 1}`} disabled={page <= 1} label={page > 1 ? `Halaman sebelumnya, halaman ${page - 1}` : "Halaman sebelumnya"}>Sebelumnya</PageButton>
        <span className="text-sm text-muted" aria-current="page">Halaman {page} dari {Math.max(1, Math.ceil(total / LIMIT))}</span>
        <PageButton to={`?page=${page + 1}`} disabled={page * LIMIT >= total} label={page * LIMIT < total ? `Halaman berikutnya, halaman ${page + 1}` : "Halaman berikutnya"}>Berikutnya</PageButton>
      </nav>
    </div>
  );
}
