import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Guard the vercel.json CSP split: enumerable origins enforced, the full
// script/connect/frame policy report-only until live Clerk traffic proves
// no origin is missing (then it should be merged into the enforced header).
const vercel = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8"));
const headers = Object.fromEntries(
  vercel.headers[0].headers.map((h: { key: string; value: string }) => [h.key, h.value]),
);

describe("vercel.json CSP", () => {
  it("enforces style/img/font/worker with Clerk + Google Fonts + https covers", () => {
    const csp = headers["Content-Security-Policy"];
    expect(csp).toContain("style-src 'self' 'unsafe-inline' https://fonts.googleapis.com");
    expect(csp).toContain("img-src 'self' data: blob: https:");
    expect(csp).toContain("font-src 'self' data: https://fonts.gstatic.com");
    expect(csp).toContain("worker-src 'self' blob:");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("keeps script/connect/frame in report-only with Clerk + Turnstile", () => {
    const ro = headers["Content-Security-Policy-Report-Only"];
    expect(ro).toContain("default-src 'self'");
    expect(ro).toContain("script-src 'self' 'unsafe-inline' https://clerk.kuromanga.id");
    expect(ro).toContain("https://challenges.cloudflare.com");
    expect(ro).toContain("connect-src 'self' https://clerk.kuromanga.id");
    expect(ro).not.toContain("unsafe-eval");
  });
});
