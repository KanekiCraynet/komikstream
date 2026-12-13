import type { CanonicalHistoryMeta, GuestProgress } from "~/lib/progress";
export async function upsertHistory(contentId: string, lastPage: number) {
  const response = await fetch("/api/history", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ contentId, lastPage }), keepalive: true,
  });
  if (!response.ok) throw new Error(`History sync failed: ${response.status}`);
}

/** Guest history titles come from localStorage/slug backfill and go
 *  stale on renames; resolve canonical DB titles for display. */
export async function fetchCanonicalHistory(entries: GuestProgress[]): Promise<CanonicalHistoryMeta[]> {
  if (!entries.length) return [];
  const ids = entries.slice(0, 100).map((e) => e.chapterId).join(",");
  const response = await fetch(`/api/history?ids=${encodeURIComponent(ids)}`);
  if (!response.ok) return [];
  const data = await response.json().catch(() => null);
  return Array.isArray(data?.items) ? data.items : [];
}
