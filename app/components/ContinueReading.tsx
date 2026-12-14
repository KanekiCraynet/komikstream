import { useEffect, useState } from "react";
import { Link } from "react-router";
import { dedupeSeries, isCompletedProgress, listGuestHistory, mergeCanonicalHistory, type GuestProgress } from "~/lib/progress";
import { fetchCanonicalHistory, upsertHistory } from "~/lib/actions/history";
import { progressPercent } from "~/lib/progress-utils";
import { canonicalChapterKey, chapterLabel } from "~/lib/chapter-label";
import { displayTitle } from "~/lib/title";
import CoverImage from "~/components/CoverImage";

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
    // Full list kept until after canonical/server merges: slicing to 6
    // first lost the 7th series when dedupe later collapsed entries.
    let all = guest;
    let canonical: Awaited<ReturnType<typeof fetchCanonicalHistory>> = [];
    let cancelled = false;
    const render = () => { if (!cancelled) setItems(dedupeSeries(mergeCanonicalHistory(all, canonical))
      // 100% = finished chapter: nothing to continue.
      .filter((e) => !isCompletedProgress(e)).slice(0, 6)); };
    render();
    fetchCanonicalHistory(guest).then((c) => { canonical = c; render(); }).catch(() => {});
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
      const byChapter = new Map<string, GuestProgress>();
      for (const e of merged) { const k = canonicalChapterKey(e.chapterId); if (!byChapter.has(k)) byChapter.set(k, e); }
      all = [...byChapter.values()];
      render();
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
          <li key={h.chapterId} className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-surface p-2.5">
            <CoverImage cover={h.cover} title={displayTitle(h.title) || "Manga"} width={48} height={64} className="h-16 w-12 shrink-0 rounded-lg bg-white/[0.07] object-cover" />
            <div className="min-w-0 flex-1">
              <Link to={`/${h.chapterId}`} className="ks-focus block min-w-0 rounded font-medium text-muted transition hover:text-purple-soft">
                <span className="block truncate">{displayTitle(h.title) || h.chapterId.replace(/-chapter-[\d.]+$/i, "").replace(/-/g, " ")}</span>
                <span className="block text-xs font-normal text-faint">
                  {h.chapterLabel ?? chapterLabel(h.chapterId)} · {progressText(h.page, h.totalPages)}
                </span>
                <ReadingProgressBar page={h.page} totalPages={h.totalPages} />
              </Link>
              {h.detailHref && (
                <Link to={h.detailHref} className="ks-focus mt-1 inline-flex min-h-8 items-center rounded-full text-xs font-semibold text-faint transition hover:text-white">
                  Detail manga
                </Link>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
