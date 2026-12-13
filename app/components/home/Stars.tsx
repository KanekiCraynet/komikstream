/** Five-star row used by the trending cards. Generic star glyph, no external asset. */
export function Stars({ rating }: { rating?: string }) {
  const value = Math.min(10, Math.max(0, parseFloat((rating ?? "").replace(",", ".")) || 0));
  const row = (cls: string) => (
    <span className="flex gap-0.5" aria-hidden="true">
      {Array.from({ length: 5 }, (_, i) => (
        <svg key={i} className={`h-3 w-3 shrink-0 ${cls}`} viewBox="0 0 24 24">
          <path d="M12 2.5l2.9 5.9 6.5.95-4.7 4.58 1.11 6.47L12 17.4l-5.81 3-1.11-6.47L.38 9.35l6.5-.95z" />
        </svg>
      ))}
    </span>
  );
  return (
    <span className="relative inline-flex" role="img" aria-label={`Rating ${rating ?? "-"}`}>
      {row("fill-white/15 text-white/15")}
      <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${value * 10}%` }}>{row("fill-gold text-gold")}</span>
    </span>
  );
}
export const SectionIcon = ({ d }: { d: string }) => (
  <span className="ks-section-icon" aria-hidden="true">
    <svg className="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d={d} /></svg>
  </span>
);
