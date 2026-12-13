# KomikStream

[![CI](https://github.com/KanekiCraynet/komikstream/actions/workflows/ci.yml/badge.svg)](https://github.com/KanekiCraynet/komikstream/actions/workflows/ci.yml)
[![CodeQL](https://github.com/KanekiCraynet/komikstream/actions/workflows/codeql.yml/badge.svg)](https://github.com/KanekiCraynet/komikstream/actions/workflows/codeql.yml)
[![Lighthouse CI](https://github.com/KanekiCraynet/komikstream/actions/workflows/lighthouse.yml/badge.svg)](https://github.com/KanekiCraynet/komikstream/actions/workflows/lighthouse.yml)
[![Release](https://img.shields.io/github/v/release/KanekiCraynet/komikstream)](https://github.com/KanekiCraynet/komikstream/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Platform baca manga, manhwa, dan manhua berbahasa Indonesia: katalog,
reader multi-mode, bookmark, riwayat baca, langganan premium (bebas
iklan), dan web push notification.

**Live: [kuromanga.id](https://kuromanga.id)**

## Fitur

- **Katalog & pencarian** — jelajah manga/manhwa/manhua, filter genre,
  halaman detail + daftar chapter.
- **Reader multi-mode** — mode baca vertikal/halaman, navigasi chapter,
  posisi baca tersimpan.
- **Bookmark & riwayat** — simpan judul, lanjutkan dari chapter terakhir
  (butuh akun Clerk; guest tetap bisa membaca).
- **Langganan premium** — bebas iklan via pembayaran iPaymu.
- **Web push** — notifikasi chapter baru (VAPID).
- **Fail-safe by design** — env auth/pembayaran/push kosong = fitur mati
  sopan, aplikasi tetap jalan sebagai guest-only.

> Migrasi **Next.js 15 → React Router 7 selesai**. Semua route sudah diport;
> `src/` (Next.js legacy) sudah dihapus dari git. Detail: [`docs/MIGRATION_RR7.md`](docs/MIGRATION_RR7.md).
>
> Catatan nama: UI memakai **KomikStream**; paket `komikstream-rr7`; dokumen
> requirement lama (SRS/PRD/dll) memakai nama proyek awal **KuroManga**.

**Stack**: React Router 7 (framework mode, SSR) · Vite 8 · TypeScript strict ·
Prisma 7 · PostgreSQL · Clerk (`@clerk/react-router`) · iPaymu · Web Push ·
Tailwind 4 · Netlify

Arsitektur lengkap + penjelasan tiap modul: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Quick Start

```bash
pnpm install
docker run -d --name komikstream-pg -e POSTGRES_PASSWORD=changeme \
  -p 55432:5432 postgres:16-alpine   # DB lokal
pnpm run db:push && pnpm run dev     # http://localhost:5173
```

Production run (react-router-serve tidak membaca `.env` — pass inline):

```bash
pnpm run build
DATABASE_URL="postgresql://postgres:changeme@localhost:55432/komikstream" pnpm run start
```

## Scripts

| Command | Deskripsi |
|---------|-----------|
| `pnpm run dev` | Vite dev server (RR7 framework mode) |
| `pnpm run build` | `prisma generate` + `react-router build` |
| `pnpm run start` | `react-router-serve ./build/server/index.js` |
| `pnpm run test` | Vitest (CSRF, Sanka image parsing, iPaymu signature) |
| `pnpm run typecheck` | `react-router typegen && tsc` |
| `pnpm run lint` | Format check + `tsc --noEmit` (belum ada eslint/prettier; lihat `scripts/check-format.mjs`) |
| `pnpm run format` | Perbaiki whitespace/EOF newline (`format:check` untuk cek saja) |
| `pnpm run db:generate` | Prisma client generate → `app/generated/prisma` (gitignored) |
| `pnpm run db:migrate` | Prisma migrate dev |
| `pnpm run db:push` | Prisma db push |

## Env

Copy `.env.example` → `.env`. Grup wajib/opsional:

- `DATABASE_URL` — PostgreSQL (wajib)
- `CLERK_PUBLISHABLE_KEY` + `CLERK_SECRET_KEY` + `CLERK_WEBHOOK_SIGNING_SECRET` — auth (kosong = guest-only)
- `IPAYMU_VA`, `IPAYMU_API_KEY`, `IPAYMU_SANDBOX` — pembayaran (kosong = langganan disabled)
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` — web push (kosong = push disabled)
- `CRON_SECRET` — wajib untuk `/api/cron/sync` (Vercel Cron harian 02:00 WIB, sync katalog dari Sanka, 10 judul/run; kosong = route tertutup 503). Lokal: `DATABASE_URL=... node scripts/sync-catalog.ts --limit 10 [--slug <slug>]`
- `APP_URL` — dipakai iPaymu return/notify URL (default `http://localhost:3000`; dev server Vite berjalan di `http://localhost:5173`, jadi set `APP_URL` ke URL dev saat menguji pembayaran lokal)

Semua fitur berbayar/auth **fail-safe**: env kosong = fitur mati sopan, bukan crash.

## Layout

```
app/                  # React Router 7 app (satu-satunya app aktif)
  root.tsx            # root layout + ClerkProvider + ErrorBoundary
  routes.ts           # route manifest (config-based)
  routes/             # modul route (loader/action/UI per file)
  lib/                # *.server.ts = server-only (db, auth, ipaymu, push, subscription)
  components/         # MangaCard, MangaReader, UI components
prisma/               # schema + seed + migrations
public/               # sw.js (push), ads.txt
docs/                 # dokumentasi
```

## Deploy

Netlify via `@netlify/vite-plugin-react-router` (`netlify.toml`: build
`pnpm run build`, publish `build/client`). Push branch → preview deploy.

## Docs

Indeks lengkap: [`docs/README.md`](docs/README.md).

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — **arsitektur + penjelasan tiap modul** (baca ini dulu)
- [`docs/MIGRATION_RR7.md`](docs/MIGRATION_RR7.md) — riwayat & status migrasi Next → RR7
- `docs/SRS.md` · `docs/PRD.md` · `docs/BRD.md` · `docs/FRS.md` — requirements (era KuroManga/Next)
- `docs/TECH_SPEC.md` — technical spec lama (era Next; delta RR7 di ARCHITECTURE)
- `docs/MAINTENANCE.md` — catatan ops
- `docs/DEV_NOTE.md`, `docs/DEV_IMPLEMENTATION_PLAN.md` — dev history
- `docs/UI_UX_ASURASCANS.md` — referensi UI

## Kontribusi

Issue dan PR diterima. Sebelum membuka PR:

1. Jalankan `pnpm run typecheck` dan `pnpm run test` — keduanya harus hijau
   (CI menjalankan hal yang sama + CodeQL + Lighthouse).
2. Ikuti pola modul yang ada: route di `app/routes/`, logika server-only
   di `app/lib/*.server.ts`. Baca [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
   untuk peta modul.
3. Jangan commit secret — env contoh hanya placeholder (lihat `.env.example`).

## License

[MIT](LICENSE)
