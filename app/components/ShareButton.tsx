import { useEffect, useRef, useState } from "react";
import { shareOrCopy } from "~/lib/share";

type Feedback = "idle" | "copied" | "failed";

/**
 * Detail-page share: native share sheet where available, otherwise
 * copies the canonical URL and confirms inline for a few seconds.
 */
export default function ShareButton({ title, url }: { title: string; url: string }) {
  const [feedback, setFeedback] = useState<Feedback>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const onClick = async () => {
    const result = await shareOrCopy({ title, text: `Baca ${title} di KuroManga`, url });
    if (result === "shared" || result === "cancelled") return;
    setFeedback(result);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setFeedback("idle"), 2500);
  };

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Bagikan ${title}`}
      className="ks-focus ks-btn-ghost w-full sm:w-auto"
    >
      {feedback === "copied" ? (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="m5 13 4 4L19 7" /></svg>
      ) : (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M12 3v13m0-13L8 7m4-4 4 4M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></svg>
      )}
      <span aria-live="polite">
        {feedback === "copied" ? "Tautan disalin" : feedback === "failed" ? "Gagal menyalin" : "Bagikan"}
      </span>
    </button>
  );
}
