# Changelog

All notable changes to this project will be documented in this file.


## [0.46.18] - 2026-12-13

### Bug Fixes
- fix(mobile): Android tap targets, bottom nav, compact reader/detail (11cad96)

### CI/CD
- ci(backup): daily encrypted DB dump artifact (40cf20d)


## [0.46.17] - 2026-12-13

### Refactoring
- refactor(audit): split home/root, CSP, 404/405, format gate (4a6ad06)


## [0.46.16] - 2026-12-13

### Bug Fixes
- fix(audit): typography scale, docs architecture (45f7f81)


## [0.46.15] - 2026-12-13

### Bug Fixes
- fix(audit): favicon K, cover fallback, deployment gate (eaecdbc)


## [0.46.14] - 2026-12-13

### Bug Fixes
- fix(vercel): remove invalid functions block (008097f)


## [0.46.13] - 2026-12-13

### Bug Fixes
- fix(sanka): synopsis, timeout, stale image refresh (a9813c3)


## [0.46.12] - 2026-12-13

### Bug Fixes
- fix(sync): aliases for 4 failed slugs (89239e3)


## [0.46.11] - 2026-12-13

### Bug Fixes
- fix(qa): genre pill, illustrator clean, history page, reader retry (f706d17)


## [0.46.10] - 2026-12-13

### Bug Fixes
- fix(backend): CDN cache headers, cron slug, proxy byte cap (e4be945)


## [0.46.9] - 2026-12-12

### Bug Fixes
- fix(qa7): sitemap chaptered only, www redirect, robots cache (c5481c5)


## [0.46.8] - 2026-12-12

### Bug Fixes
- fix(qa6): filter sync on back, detail share button (2bd0810)


## [0.46.7] - 2026-12-12

### Bug Fixes
- fix(qa5): catalog cover paint, text contrast, hero thumbs (089f791)


## [0.46.6] - 2026-12-12

### Bug Fixes
- fix(qa4): genre filters preserved, chapter sort, reader width (4bdd48e)


## [0.46.5] - 2026-12-12

### Bug Fixes
- fix(qa3): guest bookmarks, Indonesian footer pages, Escape close (b3329bf)


## [0.46.4] - 2026-12-12

### Bug Fixes
- fix(qa2): guest history, search empty, rating source, 404 frame (c23a1ec)


## [0.46.3] - 2026-12-12

### Bug Fixes
- fix(reader): progressive paint, remove opacity gate, watchdog (924f3dc)


## [0.46.2] - 2026-12-12

### Bug Fixes
- fix(reader): eager first pages, mode persist, image retry (e89331d)


## [0.46.1] - 2026-12-12

### Bug Fixes
- fix(qa): reader horizontal, rating stars, decimal comma, account card (42bcad2)


## [0.46.0] - 2026-12-12

### Features
- feat(auth): Clerk id-ID localization, KuroManga titles (9e03080)


## [0.45.4] - 2026-12-12

### Bug Fixes
- fix(auth): enable v8 middleware so Clerk runs, Indonesian titles (0a11494)


## [0.45.3] - 2026-12-12

### Bug Fixes
- fix(deps,seo,auth): safe overrides, OG default, Clerk routing (46d7c28)

### CI/CD
- ci(migrate): force session pooler port 5432 (425a3da)


## [0.45.2] - 2026-12-12

### Bug Fixes
- fix(qc): eager covers, trending snap, hero ellipsis (111007f)


## [0.45.1] - 2026-12-12

### Bug Fixes
- fix(qc): catalog covers, genre pills, latest sort, pagination ellipsis (2b6cd7c)


## [0.45.0] - 2026-12-12

### Features
- feat(catalog): hide empty series, filters sort status type, relative time (69db1e2)


## [0.44.5] - 2026-12-12

### Bug Fixes
- fix(qa): genre dropdown close, live search suggest, skeletons, chapter count (d7da37c)


## [0.44.4] - 2026-12-12

### Bug Fixes
- fix(data): UUID chapter cleanup, canonical redirects, Sanka slug guard (d3277fc)


## [0.44.3] - 2026-12-12

### Bug Fixes
- fix(ui): synopsis template, alt titles, hero dedupe, reader labels skeleton (57df87b)


## [0.44.2] - 2026-12-12

### Bug Fixes
- fix(ui): reader timeout, header consistency, hero panel, uniform cards (3d849db)


## [0.44.1] - 2026-12-12

### Bug Fixes
- fix(sync): verified slug aliases, two-source search fallback (0ed1ed4)


## [0.44.0] - 2026-12-12

### Features
- feat(seo): meta OG canonical JSON-LD sitemap robots, neutral header (726dd08)


## [0.43.4] - 2026-12-12

### Bug Fixes
- fix(qc): slug aliases, migrate workflow, public cache via loader headers (0411dd2)

### Other Changes
- Revert "fix(qc): slug aliases, migrate workflow, public cache headers, drop netlify" (fce027a)


## [0.43.3] - 2026-12-12

### Bug Fixes
- fix(qc): slug aliases, migrate workflow, public cache headers, drop netlify (1f5f766)


## [0.43.2] - 2026-12-12

### Bug Fixes
- fix(qc): img proxy SSRF, cron timing-safe, sync batch, CI on main (bf699c3)


## [0.43.1] - 2026-12-12

### Bug Fixes
- fix: chapter numbering, latest chapter, uniform cards, KuroManga titles (3107173)


## [0.43.0] - 2026-12-12

### Features
- feat(ui): Asura-reference design adaptation (08f6394)

### Chores
- chore: redeploy with CRON_SECRET (964ac60)


## [0.42.0] - 2026-12-12

### Features
- feat(sync): catalog sync job with daily cron (8483a4c)


## [0.41.5] - 2026-12-12

### Bug Fixes
- fix(reader): page indicator centre-band observer, remove empty ad slots, compact genre pills (ffeef51)


## [0.41.4] - 2026-12-12

### Bug Fixes
- fix(reader): bacakomik first, filter ad banners, proxy-first media, genre wrap (4182e9e)


## [0.41.3] - 2026-12-12

### Bug Fixes
- fix: chapter labels never UUID, image no-referrer + proxy fallback (1ac8eae)

### Chores
- chore: redeploy after migration resolve (0a57a48)


## [0.41.2] - 2026-12-12

### Bug Fixes
- fix(migrations): defensive rewrite of 5/6/7 (2a17eed)


## [0.41.1] - 2026-12-12

### Performance
- perf(backend): slim payloads, genre query, sanka circuit breaker, indexes, rate limits (f581a27)


## [0.41.0] - 2026-12-12

### Features
- feat(ui): mobile bottom nav, typography and color system, complete card/detail data (4b002fc)


## [0.40.3] - 2026-12-12

### Bug Fixes
- fix: slugify UUID slugs, restore chapters, security headers and rate limits (95f3b4c)


## [0.40.2] - 2026-12-12

### Bug Fixes
- fix(ui): populer tabs, hero info panel, detail empty state, metadata backfill (988ae5f)


## [0.40.1] - 2026-12-12

### Bug Fixes
- fix(ui): covers, populer fallback, detail metadata, genre dedupe (10d4e16)


## [0.40.0] - 2026-12-12

### Features
- feat(home): show 9 latest updates per page (99e05a4)


## [0.39.0] - 2026-12-12

### Features
- feat(ui): editorial dark redesign of public pages (391732a)


## [0.38.7] - 2026-12-12

### Bug Fixes
- fix: restore covers, cache chapters, reader empty state (2263c72)

### Chores
- chore: redeploy with clerk webhook secret (fd2e1ce)


## [0.38.6] - 2026-12-12

### Bug Fixes
- fix(db): rewrite migration 2 as data-preserving backfill (2b4d8aa)

### Chores
- chore: baseline migrate (ac40a21)
- chore: redeploy with migrate (2f5e142)


## [0.38.5] - 2026-12-12

### Bug Fixes
- fix(root): serve as guest when Clerk middleware unavailable (8e3041a)

### Chores
- chore: redeploy with env (3d56753)
- chore: redeploy trigger (910097e)
- chore: trigger Vercel production deploy (7dbaa6a)


## [0.38.4] - 2026-12-12

### Bug Fixes
- fix(health): also probe komik table (68aa944)

### Other Changes
- build: revert migrate deploy in build (failed, needs baseline check) (fc3b3bb)
- build: run prisma migrate deploy on Netlify with DIRECT_URL (773837b)


## [0.38.3] - 2026-12-12

### Bug Fixes
- fix(health): include sanitized error message (5f83224)


## [0.38.2] - 2026-12-12

### Bug Fixes
- fix(health): include raw query failure message (075b507)


## [0.38.1] - 2026-12-12

### Bug Fixes
- fix(health): surface database error code for deploy diagnosis (cc68809)

### Documentation
- docs: README badges, features, and contributing sections (5189a8f)
- docs: add MIT license, live link, and placeholder DB credentials in README (b3db602)

### Chores
- chore(ci): drop pnpm cache from release workflow (c1530c2)


## [0.38.0] - 2026-12-06

### Features
- feat(homepage): align navigation and dynamic genre UX (40adafe)
- feat: port vertical slice to React Router 7 (0e17ef3)
- feat(hardening): add launch safeguards and operations docs (8f9781e)
- feat(account): add auth monetization and notifications (291ca2a)
- feat(core): rewrite platform around manga reader (2e3be58)

### Bug Fixes
- fix(lighthouse-ci): treat malformed Clerk publishable key as auth disabled (046901b)
- fix(security): patch @hono/node-server memory leak advisory (dbaed5e)
- fix: require auth for subscription status (a8a7cb0)
- fix: harden reader and account UX (ba8a394)
- fix: harden subscriptions and remove stale deploys (018e88a)

### Documentation
- docs: rewrite README for RR7 branch + add migration status doc (ce49884)
- docs: align operations notes with current deployment (00aee6a)

### Chores
- chore: remove legacy Next.js app and align CI with RR7 (49a54d8)
- chore: refresh vulnerable transitive dependencies (522bbe3)

### Other Changes
- maintenance(docs): update ARCHITECTURE.md section 9 with Dec 2026 status (f917e9b)
- maintenance(reader/auth): reader progress flush, auth cache, rate limiting (00a5661)
- maintenance(popular/pagination): real Popular from History/Bookmark, server-side pagination, search min length, robots/sitemap (0544b75)
- maintenance(security): webhook replay guard, Clerk account deletion, Sanka timeout, health trim (a884cfd)
- maintenance(deps): bump react-router to 7.18.5, vite to ^8.3.3, security overrides, drop unused zod (5dcbfa7)
- maintenance(docs): tandai dokumen era Next.js sebagai historis, rapikan drift README/template, tambah security headers (b603d5f)
- Migration/react router v7 (#45) (3b1069c)
- merge: remove legacy Next.js app, align CI with RR7 (f851339)
- build: swap Next 15 toolchain for React Router 7 + Vite (6736a45)

