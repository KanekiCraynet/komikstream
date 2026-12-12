import { describe, expect, it } from "vitest";
import config from "./react-router.config";

// Regression: Clerk's clerkMiddleware only runs when React Router's
// v8_middleware future flag is on. Without it rootAuthLoader throws,
// clerkProvider is false, and /sign-in shows "tidak tersedia".
describe("react-router config", () => {
  it("enables v8_middleware for Clerk", () => {
    expect(config.future?.v8_middleware).toBe(true);
  });
});
