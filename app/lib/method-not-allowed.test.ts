import { describe, expect, it } from "vitest";
import { methodNotAllowed, requireMethod } from "./method-not-allowed";

describe("methodNotAllowed", () => {
  it("returns 405 with Allow header", async () => {
    const res = methodNotAllowed("GET, HEAD");
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("GET, HEAD");
    expect(await res.text()).toBe("Method not allowed");
  });

  it("requireMethod passes the allowed method and 405s others", () => {
    const post = new Request("https://kuromanga.id/api/history", { method: "POST" });
    const put = new Request("https://kuromanga.id/api/history", { method: "PUT" });
    expect(requireMethod(post, "POST")).toBeNull();
    const denied = requireMethod(put, "POST", "GET, HEAD, POST");
    expect(denied?.status).toBe(405);
    expect(denied?.headers.get("allow")).toBe("GET, HEAD, POST");
  });
});
