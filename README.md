# VoiceSense

Aplikasi web multi-pengguna berbasis AI untuk:
1. **Live Meeting Translation (Mandarin ↔ Indonesia / Inggris):** Otomatis mendeteksi saat pembicara mulai berbicara (*client-side Auto-VAD* dengan *500ms pre-roll*), mendukung **Mikrofon**, **Audio Tab Meeting Online (Zoom / Google Meet / Teams)**, maupun **Mic + Tab**, menampilkan terjemahan real-time + teks asli (汉字) + Pinyin, menyimpan arsip rapat, serta membuat **Ringkasan & Notulen Meeting AI**.
2. **Terjemahan & Makna Lirik Lagu:** Membaca terjemahan lirik lagu baris demi baris dengan deteksi otomatis **Judul - Penyanyi - Tahun Rilis**, **Makna Keseluruhan Cerita Lagu**, dan **Riwayat Baca Pribadi**.

Dibangun di atas **100% Cloudflare Free Stack** (Cloudflare Workers + Cloudflare D1) dan **Google Gemini API Free Tier**.

Live URL: `https://songsense.charlymicolas21.workers.dev/login`

## Arsitektur & Standar Engineering

- **Framework & Edge Runtime:** Next.js App Router (via `vinext`) + TypeScript Strict di **Cloudflare Workers**.
- **Database:** **Cloudflare D1** (`songsense-db`) + **Drizzle ORM** + versioned SQL migrations (`migrations/0001_init.sql` – `migrations/0003_add_meeting_sessions.sql`).
- **Autentikasi:** **Better Auth** (Email & Password Register/Login, `HttpOnly Secure SameSite=Lax Cookies`, CSRF protection, dan `WebCryptoPbkdf2Hasher` native BoringSSL agar aman dari limit 10ms CPU Cloudflare Workers Free Plan).
- **Clean / Hexagonal Architecture & Design Patterns:**
  - `src/domain/`: Pure TypeScript (Entities `translation`, `meeting`, Value Object `NormalizedLyrics`, `LineAlignmentService`, Ports, Domain Errors).
  - `src/application/`: Use Cases dengan Constructor Injection & isolasi multi-tenant anti-IDOR untuk Lirik Lagu dan Live Meeting.
  - `src/infrastructure/`: Concrete Adapters (Drizzle D1 Repos, Better Auth, LRCLIB Lookup, AI Pipeline Gemini Multimodal Native Audio + Text dengan Fallback & Auto-Discover Decorator).
  - `src/lib/audio/`: Client-side Auto-VAD state machine, 16kHz Mono PCM → WAV encoder, dan Web Audio API Mic/Tab/Mixed capture controller. Audio mentah hanya diproses *in-memory* untuk transkripsi dan tidak disimpan permanen di server.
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
npm test          # Unit tests (Domain, Audio VAD/WAV, Use Cases, Gemini Contracts) + Real D1 Integration Tests
npm run typecheck # TypeScript strict check
npm run build     # Build produksi untuk Cloudflare Workers
```

## CI/CD & Deploy ke Cloudflare Workers

Pipeline otomatis tersedia di `.github/workflows/ci.yml`:
- Setiap PR / push ke `main` menjalankan `typecheck`, `test`, dan `build`.
- Push ke `main` otomatis menerapkan migrasi D1 remote (`0003_add_meeting_sessions.sql`), membangun dan mendeploy ke Cloudflare Workers, menjalankan smoke test `/api/health/ready` & `/login`, dan melakukan rollback otomatis bila smoke test gagal.
