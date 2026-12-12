export type ShareResult = "shared" | "copied" | "cancelled" | "failed";

export interface ShareData {
  title: string;
  text?: string;
  url: string;
}

interface ShareNavigator {
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data: ShareData) => boolean;
  clipboard?: { writeText: (text: string) => Promise<void> };
}

/**
 * Native share sheet when available, clipboard copy otherwise.
 * User cancelling the sheet is not an error and must not fall
 * through to copying behind their back.
 */
export async function shareOrCopy(
  data: ShareData,
  nav: ShareNavigator = navigator,
): Promise<ShareResult> {
  if (nav.share && (!nav.canShare || nav.canShare(data))) {
    try {
      await nav.share(data);
      return "shared";
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return "cancelled";
      // fall through to clipboard
    }
  }
  if (nav.clipboard?.writeText) {
    try {
      await nav.clipboard.writeText(data.url);
      return "copied";
    } catch {
      return "failed";
    }
  }
  return "failed";
}
