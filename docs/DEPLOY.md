# Deploy (Vercel + Cloudflare + Supabase)

## Vercel build command (set in dashboard, one-time)
`pnpm run build` only. Do NOT run `prisma migrate deploy` in build:
a failed migration must not block deploys, and preview deploys must not
touch the production DB. Migrations run in GitHub Actions
`.github/workflows/migrate.yml` (push to main touching `prisma/**`, or
manual workflow_dispatch). Add repo secrets `DATABASE_URL` and
`DIRECT_URL` (same values as Vercel env) before first run.
Fallback if Actions is down: run `pnpm exec prisma migrate deploy`
locally with production env, never re-add it to the Vercel build.

Order for schema changes: merge migration -> Actions migrates ->
Vercel deploy of code that needs it. Additive/backward-compatible
migrations only, so old code keeps working between the two steps.

## Cloudflare HTML cache
Public routes send `Cache-Control: public, s-maxage=300,
stale-while-revalidate=86400` for guests and `private, no-store` when a
Clerk session cookie (`__session`/`__client_uat`) is present.
Cloudflare cache rule: cache HTML for kuromanga.id, bypass when cookie
contains `__session`. Never cache `/api/*`, `/account`, `/bookmark`,
`/history`, `/sign-in*`, `/sign-up*`.
