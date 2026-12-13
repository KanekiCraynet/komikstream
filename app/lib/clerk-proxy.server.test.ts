import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clerkFrontendApiProxy,
  clerkProxyMiddleware,
  isClerkProxyPath,
} from "./clerk-proxy.server";

afterEach(() => {
  delete process.env.CLERK_SECRET_KEY;
});

describe("isClerkProxyPath", () => {
  it("matches /__clerk and children only", () => {
    expect(isClerkProxyPath("/__clerk")).toBe(true);
    expect(isClerkProxyPath("/__clerk/v1/environment")).toBe(true);
    expect(isClerkProxyPath("/__clerkfoo")).toBe(false);
    expect(isClerkProxyPath("/manga")).toBe(false);
  });
});

describe("clerkFrontendApiProxy", () => {
  it("forwards to frontend-api.clerk.dev with proxy headers, not app Host", async () => {
    process.env.CLERK_SECRET_KEY = "sk_test_dummy";
    const fetchFn = vi.fn(async () =>
      Response.json({ ok: true }, { headers: { "set-cookie": "__session=x" } }),
    );
    const res = await clerkFrontendApiProxy(
      new Request("https://kuromanga.id/__clerk/v1/environment?a=1", {
        headers: { "cf-connecting-ip": "203.0.113.7", cookie: "__client=y" },
      }),
      fetchFn as unknown as typeof fetch,
    );
    expect(res.status).toBe(200);
    const [target, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(target).toBe("https://frontend-api.clerk.dev/v1/environment?a=1");
    const headers = new Headers(init.headers);
    expect(headers.get("Clerk-Proxy-Url")).toBe("https://kuromanga.id/__clerk");
    expect(headers.get("Clerk-Secret-Key")).toBe("sk_test_dummy");
    expect(headers.get("X-Forwarded-For")).toBe("203.0.113.7");
    expect(headers.get("cookie")).toBe("__client=y");
    expect(headers.has("host")).toBe(false);
  });

  it("rewrites FAPI Location back under /__clerk", async () => {
    process.env.CLERK_SECRET_KEY = "sk_test_dummy";
    const fetchFn = vi.fn(async () =>
      new Response(null, {
        status: 307,
        headers: { location: "https://frontend-api.clerk.dev/v1/oauth_callback?x=1" },
      }),
    );
    const res = await clerkFrontendApiProxy(
      new Request("https://kuromanga.id/__clerk/v1/sign_ins"),
      fetchFn as unknown as typeof fetch,
    );
    expect(res.headers.get("location")).toBe(
      "https://kuromanga.id/__clerk/v1/oauth_callback?x=1",
    );
  });

  it("500s without secret key instead of proxying unauthenticated", async () => {
    const fetchFn = vi.fn();
    const res = await clerkFrontendApiProxy(
      new Request("https://kuromanga.id/__clerk/v1/environment"),
      fetchFn as unknown as typeof fetch,
    );
    expect(res.status).toBe(500);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe("clerkProxyMiddleware", () => {
  it("passes non-proxy paths to next()", async () => {
    const next = vi.fn(async () => new Response("page"));
    const res = await clerkProxyMiddleware()(
      { request: new Request("https://kuromanga.id/manga") },
      next,
    );
    expect(await res.text()).toBe("page");
    expect(next).toHaveBeenCalledOnce();
  });
});
