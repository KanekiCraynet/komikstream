import { useEffect, useState } from "react";
import { Link } from "react-router";
import { dedupeSeries, listGuestHistory, mergeCanonicalHistory, type GuestProgress } from "~/lib/progress";
import { fetchCanonicalHistory, upsertHistory } from "~/lib/actions/history";
import { progressPercent } from "~/lib/progress-utils";
import { canonicalChapterKey, chapterLabel } from "~/lib/chapter-label";
import { displayTitle } from "~/lib/title";

/** Decorative bar; the adjacent text carries page/percent, so the
 *  bar itself stays out of the accessibility tree. */
export function ReadingProgressBar({ page, totalPages }: { page: number; totalPages?: number }) {
  const percent = progressPercent(page, totalPages);
  if (percent === null) return null;
  return (
    <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-full bg-white/10">
      <span className="block h-full rounded-full bg-purple" style={{ width: `${percent}%` }} />
    </span>
  );
}

export function progressText(page: number, totalPages?: number): string {
  const percent = progressPercent(page, totalPages);
  return percent === null
    ? `halaman ${page + 1}`
    : `halaman ${page + 1} dari ${totalPages} · ${percent}%`;
}

/**
 * Guest "Lanjutkan membaca" from localStorage history. Client-only:
 * first render (SSR + hydration) is empty, the effect fills it, so
 * there is no hydration mismatch; signed-in readers have no guest
 * entries recorded and simply never see the section. Hidden when
 * there is nothing to continue.
 */
export default function ContinueReading() {
  const [items, setItems] = useState<GuestProgress[]>([]);
  useEffect(() => {
    const guest = listGuestHistory();
    setItems(dedupeSeries(guest).slice(0, 6));
    let cancelled = false;
    fetchCanonicalHistory(guest).then((canonical) => {
      if (!cancelled) setItems((prev) => dedupeSeries(
        mergeCanonicalHistory(prev, canonical)).slice(0, 6));
    }).catch(() => {});
    // Sync: logged-in readers get server history merged in, and guest
    // entries newer than the server copy are pushed up (guest -> login
    // no longer loses Continue). Failures stay guest-only.
    fetch("/api/history").then((r) => (r.ok ? r.json() : null)).then((data) => {
      if (cancelled || !data?.authenticated || !Array.isArray(data.items)) return;
      const server = data.items as GuestProgress[];
      const serverById = new Map(server.map((e) => [canonicalChapterKey(e.chapterId), e]));
      for (const g of guest.slice(0, 20)) {
        const sv = serverById.get(canonicalChapterKey(g.chapterId));
        if (!sv || String(g.updatedAt) > String(sv.updatedAt))
          void upsertHistory(g.chapterId, g.page).catch(() => {});
      }
      const merged = [...guest, ...server]
        .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
      const byChapter = [...new Map(merged.map((e) => [canonicalChapterKey(e.chapterId), e])).values()];
      if (!cancelled) setItems(dedupeSeries(byChapter).slice(0, 6));
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);
  if (!items.length) return null;
  return (
    <section aria-labelledby="continue-heading" className="ks-panel">
      <div className="ks-section-head !mb-4">
        <h2 id="continue-heading" className="ks-section-title">Lanjutkan membaca</h2>
        <Link to="/history" className="ks-focus inline-flex min-h-12 items-center rounded-full px-3 text-sm font-semibold text-purple-soft hover:text-white">
          Riwayat
        </Link>
      </div>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {items.map((h) => (
          <li key={h.chapterId} className="rounded-xl border border-white/[0.08] bg-surface px-4 py-2">
            <Link to={`/${h.chapterId}`} className="ks-focus flex min-h-12 min-w-0 flex-col justify-center rounded font-medium text-muted transition hover:text-purple-soft">
              <span className="truncate">{displayTitle(h.title) || h.chapterId.replace(/-chapter-[\d.]+$/i, "").replace(/-/g, " ")}</span>
              <span className="text-xs font-normal text-faint">
                {h.chapterLabel ?? chapterLabel(h.chapterId)} · {progressText(h.page, h.totalPages)}
              </span>
              <ReadingProgressBar page={h.page} totalPages={h.totalPages} />
            </Link>
            {h.detailHref && (
              <Link to={h.detailHref} className="ks-focus inline-flex min-h-12 items-center rounded-full px-2 text-xs font-semibold text-faint transition hover:text-white">
                Detail manga
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
