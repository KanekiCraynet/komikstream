import { Link } from "react-router";
import { formatRating, imgProxy } from "~/lib/chapter-label";
import { extractGenres, mergeMetadata } from "~/lib/manga-types";
import { getCover, initials } from "~/lib/manga-card-helpers";
import { pageHref } from "~/lib/pagination";
import { SectionIcon } from "./Stars";
import { chSlug, type HomeCardItem } from "./shared";

export default function LatestSection({
  items,
  latestPage,
  latestPageCount,
  searchParams,
}: {
  items: HomeCardItem[];
  latestPage: number;
  latestPageCount: number;
  searchParams: URLSearchParams;
}) {
  return (
    <>
    {/* LATEST UPDATES */}
    <section id="update-terbaru" aria-labelledby="latest-heading" className="ks-panel scroll-mt-20">
      <div className="ks-section-head">
        <h2 id="latest-heading" className="ks-section-title"><SectionIcon d="M12 8v4l3 3m6-3a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" />Update terbaru</h2>
        <Link to="/manga" className="ks-focus ks-pill-action">Lihat semua</Link>
      </div>
      {items.length ? (
        <div className="grid grid-cols-1 gap-x-6 xl:grid-cols-2">
          {items.map((item) => {
            const slug = item.topChapters[0]?.slug ?? chSlug(item);
            return (
              <article key={item.id} className="flex gap-4 border-b border-border/60 py-4 last:border-b-0">
                <Link
                  to={slug ? `/${slug}` : `/manga/${item.slug}`}
                  className="ks-focus group h-[120px] w-[90px] shrink-0 overflow-hidden rounded-lg border border-border"
                >
                  {getCover(item.chapters) ? (
                    <img referrerPolicy="no-referrer"
                      src={getCover(item.chapters)!}
                      alt={`${item.title} cover`}
                      className="h-full w-full bg-white/[0.07] object-cover object-top transition duration-500 group-hover:scale-[1.05]"
                      loading="lazy"
                      onError={(e) => {
                        const i = e.currentTarget;
                        const cover = getCover(item.chapters);
                        if (!i.dataset.proxied && cover) { i.dataset.proxied = "1"; i.src = imgProxy(cover); }
                        else { i.onerror = null; i.src = "/images/default-cover.svg"; }
                      }}
                    />
                  ) : (
    <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-elevated" aria-hidden="true"><span className="font-display text-2xl font-extrabold text-purple-soft">{initials(item.title)}</span></div>
                  )}
                </Link>
                <div className="flex min-w-0 flex-1 flex-col">
                  <Link to={slug ? `/${slug}` : `/manga/${item.slug}`} className="ks-focus rounded-sm">
                    <h3 className="mb-2.5 line-clamp-2 text-body font-bold leading-5 transition-colors hover:text-purple-soft">{item.title}</h3>
                  </Link>
                  {item.topChapters.length ? (
                    <div className="flex flex-col sm:pl-2">
                      {item.topChapters.map((chapter) => (
                        <Link key={chapter.slug} to={`/${chapter.slug}`} className="ks-focus group/ch -mx-2 grid min-h-12 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-2 transition hover:bg-white/[0.04]">
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="truncate text-sm font-medium text-muted transition-colors group-hover/ch:text-purple-soft">{chapter.label}</span>
                            {chapter.isNew && <span className="shrink-0 rounded-full bg-purple px-2 py-0.5 text-micro font-extrabold uppercase tracking-wide text-white">Baru</span>}
                          </span>
                          {chapter.date && <time className="shrink-0 text-micro tabular-nums text-faint">{chapter.date}</time>}
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs leading-5 text-muted">
                      {[extractGenres(item.genres).slice(0, 3).map((g) => g.name).join(", "),
                        mergeMetadata(item.chapters, item.genres).status,
                        formatRating(mergeMetadata(item.chapters, item.genres).rating) ? `★ ${formatRating(mergeMetadata(item.chapters, item.genres).rating)}` : undefined,
                       ].filter(Boolean).join(" · ") ||
                        `Baru ditambahkan · ${new Date(item.updatedAt).toLocaleDateString("id", { day: "numeric", month: "short", year: "numeric" })}`}
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="ks-surface rounded-2xl px-6 py-16 text-center"><p className="text-sm text-muted">Belum ada update terbaru.</p><Link to="/manga" className="ks-focus ks-btn-primary mt-5">Jelajahi katalog</Link></div>
      )}

      {latestPageCount > 1 && (
        <nav className="mt-6 flex items-center justify-center gap-1.5" aria-label="Navigasi halaman update terbaru">
          {latestPage === 1
            ? <span role="link" aria-disabled="true" aria-label="Halaman sebelumnya" className="ks-page-btn px-0 pointer-events-none opacity-40">‹</span>
            : <Link to={`${pageHref(searchParams, "latestPage", latestPage - 1)}#update-terbaru`} aria-label="Halaman sebelumnya" className="ks-focus ks-page-btn px-0">‹</Link>}
          {[...new Set([1, latestPage - 1, latestPage, latestPage + 1, latestPageCount].filter((n) => n >= 1 && n <= latestPageCount))]
            .sort((a, b) => a - b)
            .flatMap((pageNum, i, arr) => [
              ...(i > 0 && pageNum - arr[i - 1] > 1 ? [<span key={`gap-${pageNum}`} className="px-1 text-faint" aria-hidden="true">…</span>] : []),
              <Link key={pageNum} to={`${pageHref(searchParams, "latestPage", pageNum)}#update-terbaru`} aria-label={`Halaman ${pageNum}`}
                aria-current={latestPage === pageNum ? "page" : undefined}
                className={`ks-focus ks-page-btn px-0 ${latestPage === pageNum ? "border-purple bg-purple text-white hover:bg-purple-hover" : ""}`}>{pageNum}</Link>,
            ])}
          {latestPage === latestPageCount
            ? <span role="link" aria-disabled="true" aria-label="Halaman berikutnya" className="ks-page-btn px-0 pointer-events-none opacity-40">›</span>
            : <Link to={`${pageHref(searchParams, "latestPage", latestPage + 1)}#update-terbaru`} aria-label="Halaman berikutnya" className="ks-focus ks-page-btn px-0">›</Link>}
        </nav>
      )}
    </section>
    </>
  );
}
