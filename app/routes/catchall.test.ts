import { describe, expect, it } from "vitest";
import { action, loader } from "./catchall";

// Quiet 404: unmatched paths must throw a handled 404 Response (root
// ErrorBoundary renders it, nothing is logged as a function error),
// never fall through to React Router's "No route matches URL" error.
function thrown(fn: () => unknown): Response {
  try {
    fn();
  } catch (e) {
    if (e instanceof Response) return e;
    throw e;
  }
  throw new Error("expected a thrown Response");
}

describe("catchall route", () => {
  it("404s unknown document paths", () => {
    const res = thrown(() =>
      loader({ request: new Request("https://kuromanga.id/foo/bar") } as never),
    );
    expect(res.status).toBe(404);
  });

  it("404s unknown api paths as JSON", async () => {
    const res = thrown(() =>
      loader({ request: new Request("https://kuromanga.id/api/nope") } as never),
    );
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not found" });
  });

  it("404s non-GET probes via action", () => {
    const res = thrown(() =>
      action({
        request: new Request("https://kuromanga.id/foo/bar", { method: "POST" }),
      } as never),
    );
    expect(res.status).toBe(404);
  });
});
