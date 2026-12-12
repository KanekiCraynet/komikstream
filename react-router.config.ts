import type { Config } from "@react-router/dev/config";

export default {
  // Config options...
  // Server-side render by default, to enable SPA mode set this to `false`
  ssr: true,
  // Required for Clerk: without this, the root `middleware` export is
  // ignored, clerkMiddleware never runs, and rootAuthLoader throws
  // "clerkMiddleware() not detected" -> clerkProvider false -> sign-in
  // renders "tidak tersedia" even with valid env keys.
  future: { v8_middleware: true },
} satisfies Config;
