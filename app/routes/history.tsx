import { useEffect, useState } from "react";
import { Form, Link } from "react-router";
import type { Route } from "./+types/history";
import { prisma } from "~/lib/db.server";
import { getCurrentUserId } from "~/lib/auth.server";
import { requireSameOrigin } from "~/lib/csrf.server";
import { seoMeta } from "~/lib/seo";
import { clearGuestHistory, listGuestHistory, removeGuestHistory, type GuestProgress } from "~/lib/progress";
import { chapterLabel } from "~/lib/chapter-label";
import { formatCountId } from "~/lib/format";

const LIMIT = 20;

export function headers() {
  return { "Cache-Control": "private, no-store" };
}

export function meta() {
  return seoMeta({ title: "Riwayat Baca — KuroManga", noindex: true });
}

export async function loader(args: Route.LoaderArgs) {
  const userId = await getCurrentUserId(args);
  if (!userId) return { items: [], total: 0, page: 1, guest: true };
  const page = Math.min(1000, Math.max(1, Math.floor(Number(new URL(args.request.url).searchParams.get("page")) || 1)));
  const where = { userId, contentType: "komik" };
  const [items, total] = await Promise.all([
    prisma.history.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * LIMIT,
      take: LIMIT,
    }),
    prisma.history.count({ where }),
  ]);
  return { items, total, page, guest: false };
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
  await prisma.history.deleteMany({
    where: { userId, contentId, contentType: "komik" },
  });
  return { ok: true };
}

export default function HistoryPage({ loaderData }: Route.ComponentProps) {
  const { items, total, page, guest } = loaderData;
  // Guests: history lives in localStorage (recorded by the reader).
  const [guestItems, setGuestItems] = useState<GuestProgress[] | null>(null);
  useEffect(() => { if (guest) setGuestItems(listGuestHistory()); }, [guest]);

  if (guest) {
    return (
      <main className="ks-container max-w-3xl py-10">
        <div className="mb-4 flex items-center justify-between">
          <h1 className="ks-h2">Riwayat baca{guestItems?.length ? ` (${guestItems.length})` : ""}</h1>
          {!!guestItems?.length && (
            <button type="button" className="ks-focus min-h-12 rounded-full px-3 text-sm text-red-400 hover:text-red-300"
              onClick={() => { clearGuestHistory(); setGuestItems([]); }}>
              Hapus semua
            </button>
          )}
        </div>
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
                <Link to={`/${h.chapterId}`} className="ks-focus flex min-h-12 min-w-0 flex-col justify-center rounded font-medium text-muted transition hover:text-purple-soft">
                  <span className="truncate">{h.title ?? h.chapterId.replace(/-chapter-[\d.]+$/i, "").replace(/-/g, " ")}</span>
                  <span className="text-xs font-normal text-faint">{h.chapterLabel ?? chapterLabel(h.chapterId)} · halaman {h.page + 1} · {new Date(h.updatedAt).toLocaleDateString("id", { day: "numeric", month: "short", year: "numeric" })}</span>
                </Link>
                <button type="button" aria-label={`Hapus riwayat ${h.title ?? h.chapterId}`}
                  className="ks-focus ml-2 inline-flex min-h-12 shrink-0 items-center rounded-full px-3 text-sm font-semibold text-red-300 transition hover:bg-red-500/10"
                  onClick={() => { removeGuestHistory(h.chapterId); setGuestItems(listGuestHistory()); }}>
                  Hapus
                </button>
              </div>
            ))}
          </div>
        )}
      </main>
    );
  }

  if (items.length === 0) {
    return (
      <main className="ks-container max-w-3xl py-10">
        <h1 className="ks-h2 mb-5">Riwayat baca</h1>
        <div className="rounded-2xl border border-border bg-surface px-6 py-14 text-center">
          <p className="text-muted">Belum ada riwayat baca. Chapter yang kamu baca akan muncul di sini.</p>
          <Link to="/manga" className="ks-focus ks-btn-primary mt-6">Jelajahi katalog</Link>
        </div>
      </main>
    );
  }

  return (
    <main className="ks-container max-w-3xl py-10">
      <div className="flex items-center justify-between mb-4">
        <h1 className="ks-h2">Riwayat baca ({formatCountId(total)})</h1>
        <Form method="post">
          <input type="hidden" name="intent" value="clear" />
          <button className="text-sm text-red-400 hover:text-red-300">
            Clear all
          </button>
        </Form>
      </div>
      <div className="space-y-2">
        {items.map((h) => (
          <div
            key={h.id}
            className="flex min-h-14 items-center justify-between rounded-xl border border-white/[0.08] bg-surface px-4 py-2"
          >
            <Link
              to={`/komik/${h.contentId}`}
              className="ks-focus flex min-h-12 min-w-0 items-center truncate rounded font-medium text-muted transition hover:text-purple-soft"
            >
              {h.contentId} — page {h.lastPage}
            </Link>
            <Form method="post">
              <input type="hidden" name="contentId" value={h.contentId} />
              <button
                aria-label={`Delete history ${h.contentId}`}
                className="ks-focus ml-2 inline-flex min-h-12 shrink-0 items-center rounded-full px-3 text-sm font-semibold text-red-300 transition hover:bg-red-500/10"
              >
                Delete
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
