import { Link } from "react-router";
import type { ReactNode } from "react";

/** Pager prev/next: disabled renders a span, never a focusable link to
 *  page 0 / past-the-end (aria-disabled on a live href still navigates
 *  via keyboard). */
export default function PageButton({ to, disabled, label, focusKey, children }: {
  to: string; disabled: boolean; label?: string; focusKey?: string; children: ReactNode;
}) {
  const cls = `ks-focus ks-page-btn ${disabled ? "pointer-events-none opacity-40" : ""}`;
  if (disabled)
    return <span role="link" aria-disabled="true" aria-label={label} data-focus-key={focusKey} className={cls}>{children}</span>;
  return <Link to={to} aria-label={label} data-focus-key={focusKey} className={cls}>{children}</Link>;
}
