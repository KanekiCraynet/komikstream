/** Indonesian number display: 12345 -> "12.345", compact views stay readable. */
const idNumber = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const idCompact = new Intl.NumberFormat("id-ID", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export function formatCountId(value: number | null | undefined): string {
  return Number.isFinite(value) ? idNumber.format(value as number) : "0";
}

/** Parse source view counts: "12.345", "12,3 rb", "1.2M", "3 jt", plain numbers. */
export function parseViewCount(raw?: string | number | null): number {
  if (typeof raw === "number") return Number.isFinite(raw) && raw > 0 ? raw : 0;
  if (!raw) return 0;
  const s = String(raw).trim().toLowerCase().replace(/\s*(pembaca|views?|dibaca)$/i, "");
  const mult = /(?:jt|juta|m)$/.test(s) ? 1_000_000
    : /(?:rb|ribu|k)$/.test(s) ? 1_000
    : /(?:miliar|b)$/.test(s) ? 1_000_000_000 : 1;
  const num = s.replace(/(?:jt|juta|miliar|rb|ribu|[kmb])$/, "").trim();
  if (!num) return 0;
  // With a suffix, comma/dot is decimal; without, dots are id-ID thousands.
  const normalized = mult > 1
    ? num.replace(/\.(?=\d{3}\b)/g, "").replace(",", ".")
    : num.replace(/\./g, "").replace(",", ".");
  const n = Number(normalized);
  return Number.isFinite(n) && n > 0 ? n * mult : 0;
}

export function formatViewsId(raw?: string | number | null): string | undefined {
  const n = parseViewCount(raw);
  return n > 0 ? idCompact.format(n) : undefined;
}
