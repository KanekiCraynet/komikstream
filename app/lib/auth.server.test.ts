import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Regression test for the Lighthouse CI failure (Dec 2026): the workflow
 * sets CLERK_PUBLISHABLE_KEY=pk_test_dummy, which is not a real Clerk
 * key — Clerk's `assertValidPublishableKey` (fatal) throws "Publishable
 * key not valid." on the first request that touches Clerk, so every
 * request to `/` returned 500 and the workflow's "Wait for server to be
 * ready" step timed out after 60s even though the server was listening.
 * A malformed key must disable Clerk instead of crashing requests.
 */
vi.mock("~/lib/db.server", () => ({ prisma: {} }));

const makeKey = (prefix: "pk_test_" | "pk_live_", frontendApi: string) =>
  prefix + Buffer.from(`${frontendApi}$`).toString("base64").replace(/=+$/, "");

describe("isValidPublishableKey", () => {
  it("accepts a well-formed test key", async () => {
    const { isValidPublishableKey } = await import("~/lib/auth.server");
    expect(
      isValidPublishableKey(makeKey("pk_test_", "clerk.example-1.clerk.accounts.dev")),
    ).toBe(true);
  });

  it("accepts a well-formed live key", async () => {
    const { isValidPublishableKey } = await import("~/lib/auth.server");
    expect(isValidPublishableKey(makeKey("pk_live_", "clerk.example.com"))).toBe(true);
  });

  it("rejects the CI dummy key pk_test_dummy", async () => {
    const { isValidPublishableKey } = await import("~/lib/auth.server");
    expect(isValidPublishableKey("pk_test_dummy")).toBe(false);
  });

  it("rejects missing, empty, and wrong-prefix keys", async () => {
    const { isValidPublishableKey } = await import("~/lib/auth.server");
    expect(isValidPublishableKey(undefined)).toBe(false);
    expect(isValidPublishableKey("")).toBe(false);
    expect(isValidPublishableKey("sk_test_dummy")).toBe(false);
    expect(isValidPublishableKey("pk_test_")).toBe(false);
  });

  it("rejects keys that do not split into exactly 3 parts", async () => {
    const { isValidPublishableKey } = await import("~/lib/auth.server");
    expect(isValidPublishableKey("pk_test_a_b")).toBe(false);
  });

  it("rejects keys whose payload is not base64 or has no frontend API", async () => {
    const { isValidPublishableKey } = await import("~/lib/auth.server");
    // non-base64 characters
    expect(isValidPublishableKey("pk_test_!!!")).toBe(false);
    // decodes, but no trailing "$"
    expect(
      isValidPublishableKey(
        "pk_test_" + Buffer.from("clerk.example.com").toString("base64"),
      ),
    ).toBe(false);
    // decodes with "$" but no "." in the frontend API
    expect(
      isValidPublishableKey("pk_test_" + Buffer.from("localhost$").toString("base64")),
    ).toBe(false);
  });
});

describe("clerkEnabled", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("is false with the CI dummy keys", async () => {
    process.env.CLERK_PUBLISHABLE_KEY = "pk_test_dummy";
    process.env.CLERK_SECRET_KEY = "sk_test_dummy";
    const mod = await import("~/lib/auth.server");
    expect(mod.clerkEnabled).toBe(false);
  });

  it("is true with well-formed keys", async () => {
    process.env.CLERK_PUBLISHABLE_KEY = makeKey(
      "pk_test_",
      "clerk.example-1.clerk.accounts.dev",
    );
    process.env.CLERK_SECRET_KEY = "sk_test_dummy";
    const mod = await import("~/lib/auth.server");
    expect(mod.clerkEnabled).toBe(true);
  });

  it("is false when either key is missing", async () => {
    delete process.env.CLERK_PUBLISHABLE_KEY;
    delete process.env.CLERK_SECRET_KEY;
    const mod = await import("~/lib/auth.server");
    expect(mod.clerkEnabled).toBe(false);
  });
});
