# SongSense

Aplikasi web multi-pengguna untuk membaca terjemahan lirik lagu berbahasa Inggris ke Bahasa Indonesia baris demi baris, lengkap dengan deteksi otomatis **Judul - Penyanyi**, **Makna Keseluruhan Cerita Lagu**, dan **Riwayat Baca Pribadi**.

Dibangun di atas **100% Cloudflare Free Stack** (Cloudflare Workers + Cloudflare D1) dan **Google Gemini API Free Tier**.

Live URL: `https://songsense.charlymicolas21.workers.dev/login`

## Arsitektur & Standar Engineering

- **Framework & Edge Runtime:** Next.js App Router (via `vinext`) + TypeScript Strict di **Cloudflare Workers**.
- **Database:** **Cloudflare D1** (`songsense-db`) + **Drizzle ORM** + versioned SQL migrations (`migrations/`).
- **Autentikasi:** **Better Auth** (Email & Password Register/Login, `HttpOnly Secure SameSite=Lax Cookies`, CSRF protection, dan `WebCryptoPbkdf2Hasher` yang berjalan di native BoringSSL agar aman dari limit 10ms CPU Cloudflare Workers Free Plan).
- **Clean / Hexagonal Architecture & Design Patterns:**
  - `src/domain/`: Pure TypeScript (Value Object `NormalizedLyrics`, `LineAlignmentService`, Ports, Domain Errors).
  - `src/application/`: Use Cases dengan Constructor Injection & isolasi multi-tenant anti-IDOR.
  - `src/infrastructure/`: Concrete Adapters (Drizzle D1 Repos, Better Auth, LRCLIB Lookup, AI Pipeline dengan `FallbackTranslatorDecorator` `gemini-2.5-flash` -> `gemini-2.5-flash-lite` dan `AlignmentGuardDecorator` 1-to-1).
  - **Shared Translation Catalog + Per-User Histories:** Lirik identik lintas pengguna memakai ulang katalog terjemahan bersama via `SHA-256` sehingga menghemat kuota gratis Gemini API, sementara riwayat, judul kustom, dan soft delete (`deleted_at`) tetap terisolasi penuh per pengguna.
- **Error Handling & Observability:** RFC 7807 (`application/problem+json`), `X-Correlation-ID`, JSON structured logging dengan masking data sensitif, Cloudflare Workers Logs & Traces, serta `/api/health/live` & `/api/health/ready`.

## Setup Development Lokal

1. Instal dependensi:
   ```bash
   npm install
   ```
2. Salin `.dev.vars.example` menjadi `.dev.vars` lalu isi `GEMINI_API_KEY` (dapatkan gratis di Google AI Studio) dan `BETTER_AUTH_SECRET`:
   ```bash
   cp .dev.vars.example .dev.vars
   ```
3. Terapkan migrasi Cloudflare D1 lokal (tidak memerlukan Docker):
   ```bash
   npm run db:migrate:local
   ```
4. Jalankan server lokal:
   ```bash
   npm run dev
   ```
   Buka `http://localhost:5173`.

## Menjalankan Pengujian

```bash
npm test          # Unit tests (Domain, Use Cases, PBKDF2, Decorators, Gemini Contract) + Real D1 Integration Test
npm run typecheck # TypeScript strict check
npm run build     # Build produksi untuk Cloudflare Workers
```

## CI/CD & Deploy ke Cloudflare Workers

Pipeline otomatis tersedia di `.github/workflows/ci.yml` (mengikuti pola `stock-mate-v2`):
- Setiap PR / push ke `main` menjalankan `typecheck`, `test`, dan `build`.
- Jika `CLOUDFLARE_API_TOKEN` dan `CLOUDFLARE_ACCOUNT_ID` diset di GitHub Repository Secrets, push ke `main` otomatis menerapkan migrasi D1 remote, membangun dan mendeploy ke Cloudflare Workers, menjalankan smoke test `/api/health/ready`, dan melakukan rollback otomatis bila smoke test gagal.

Untuk mengatur secret aplikasi di Cloudflare Workers:
```bash
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put BETTER_AUTH_SECRET
npx wrangler secret put BETTER_AUTH_URL
```
