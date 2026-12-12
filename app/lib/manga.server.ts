export function parseImages(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item: unknown): string | null => {
      if (typeof item === "string") return item;
      if (
        item &&
        typeof item === "object" &&
        "url" in item &&
        typeof item.url === "string"
      ) {
        return item.url;
      }
      return null;
    })
    .filter((url): url is string => url !== null && url.startsWith("https://")).slice(0, 300);
}

type SourceName = "bacakomik" | "komikindo";

const SANKA_BASE = (process.env.SANKA_BASE_URL ?? "https://www.sankavollerei.web.id").replace(/\/$/, "");

const SOURCE_URL: Record<SourceName, string> = {
  bacakomik: `${SANKA_BASE}/comic/bacakomik`,
  komikindo: `${SANKA_BASE}/comic/komikindo`,
};

export async function fetchSankaChapter(
  chapterId: string,
  source: SourceName = "bacakomik",
) {
  let response: Response;
  try {
    response = await fetch(
      `${SOURCE_URL[source]}/chapter/${encodeURIComponent(chapterId)}`,
      {
        headers: { "user-agent": "KomikStream development reader" },
        signal: AbortSignal.timeout(5000),
      },
    );
  } catch {
    // Network error or 5s timeout: no chapter data.
    return null;
  }
  if (!response.ok) return null;
  let body: {
    success?: boolean;
    title?: string;
    images?: unknown;
    navigation?: { next?: string | null; prev?: string | null };
    data?: {
      title?: string;
      images?: unknown;
      navigation?: { next?: string | null; prev?: string | null };
    };
  };
  try {
    body = (await response.json()) as typeof body;
  } catch {
    // Malformed / non-JSON body: no chapter data.
    return null;
  }
  if (!body.success) return null;
  const data = source === "komikindo" ? body.data : body;
  if (!data) return null;
  return {
    title: data.title ?? chapterId,
    images: parseImages(data.images),
    next: data.navigation?.next ?? null,
    prev: data.navigation?.prev ?? null,
  };
}
