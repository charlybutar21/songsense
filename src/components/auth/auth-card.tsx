"use client";

import Link from "next/link";
import type React from "react";
import { BrandMark } from "@/src/components/ui/brand-mark";
import { ThemeToggle } from "@/src/components/ui/theme-toggle";

interface AuthCardProps {
  readonly activeRoute: "login" | "register";
  readonly eyebrow: string;
  readonly heading: string;
  readonly subheading: string;
  readonly footerPrompt: string;
  readonly footerLinkLabel: string;
  readonly footerLinkHref: string;
  readonly children: React.ReactNode;
}

export function AuthCard({
  activeRoute,
  eyebrow,
  heading,
  subheading,
  footerPrompt,
  footerLinkLabel,
  footerLinkHref,
  children,
}: AuthCardProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <header className="mx-auto flex h-[4.5rem] w-full max-w-[72rem] items-center justify-between px-5 sm:px-10">
        <Link
          href="/login"
          aria-label="VoiceSense"
          className="inline-flex items-center gap-2.5 text-[var(--ink)] no-underline"
        >
          <BrandMark size={36} />
        </Link>

        <nav aria-label="Navigasi akun" className="flex items-center gap-7 text-sm font-medium">
          <Link
            href="/login"
            aria-current={activeRoute === "login" ? "page" : undefined}
            className={`py-1 transition-colors ${
              activeRoute === "login"
                ? "border-b-2 border-[var(--accent)] text-[var(--accent)]"
                : "text-[var(--ink)] hover:text-[var(--accent)]"
            }`}
          >
            Masuk
          </Link>
          <Link
            href="/register"
            aria-current={activeRoute === "register" ? "page" : undefined}
            className={`py-1 transition-colors ${
              activeRoute === "register"
                ? "border-b-2 border-[var(--accent)] text-[var(--accent)]"
                : "text-[var(--ink)] hover:text-[var(--accent)]"
            }`}
          >
            Daftar
          </Link>
        </nav>

        <ThemeToggle />
      </header>

      <main className="mx-auto flex w-full max-w-[72rem] flex-1 flex-col justify-center px-5 py-8 sm:px-10">
        <div className="font-mono-meta mb-8 flex items-center justify-between gap-4 text-[0.68rem] tracking-[0.04em] text-[var(--muted)]">
          <span>AI live translate & lyric reader</span>
          <span className="hidden sm:inline">Live translate · Mandarin · Indonesia · English</span>
        </div>

        <div className="grid w-full items-start gap-12 lg:grid-cols-[1.2fr_0.95fr] lg:gap-16">
          <section className="space-y-6">
            <div>
              <p className="mb-3 text-sm text-[var(--muted)]">
                Pahami setiap percakapan dan lirik lintas bahasa dengan lebih cepat.
              </p>
              <h1 className="font-editorial m-0 text-[clamp(3rem,5.4vw,4.6rem)] leading-[0.96] font-normal tracking-[-0.055em] text-[var(--ink)]">
                Voice
                <em className="mt-[0.06em] ml-[0.38em] block text-[var(--accent)] italic">
                  Sense
                </em>
              </h1>
            </div>

            <p className="max-w-lg text-[0.95rem] leading-relaxed text-[var(--ink-secondary)]">
              Dengarkan dan terjemahkan percakapan Mandarin, Bahasa Indonesia, dan English secara otomatis saat pembicara mulai berbicara, lengkap dengan Pinyin dan ringkasan sesi, atau nikmati ruang baca terjemahan lirik lagu baris demi baris.
            </p>

            <div className="border-t border-[var(--line)] pt-5">
              <p className="font-mono-meta text-[0.66rem] tracking-[0.04em] text-[var(--muted)] uppercase">
                Contoh Live Translate
              </p>
              <p className="font-editorial mt-2 text-lg font-normal tracking-[-0.02em] text-[var(--ink)]">
                Mandarin <span className="text-[var(--accent)] italic">→ Bahasa Indonesia</span>
              </p>
              <div className="mt-3 space-y-1">
                <p className="font-editorial text-base text-[var(--ink)]">
                  Kita perlu menyelesaikan integrasi API sebelum hari Jumat minggu ini.
                </p>
                <p className="text-sm text-[var(--muted)]">
                  我们需要在本周五之前完成 API 集成。 · Wǒmen xūyào zài běn zhōuwǔ zhīqián wánchéng API jíchéng.
                </p>
              </div>
            </div>
          </section>

          <section className="editorial-panel p-6 sm:p-8">
            <p className="font-mono-meta text-[0.66rem] tracking-[0.04em] text-[var(--muted)] uppercase">
              {eyebrow}
            </p>
            <h2 className="font-editorial mt-1.5 text-[1.75rem] leading-tight font-normal tracking-[-0.03em] text-[var(--ink)]">
              {heading}
            </h2>
            <p className="mt-1.5 text-sm text-[var(--muted)]">{subheading}</p>

            <div className="mt-6">{children}</div>

            <p className="mt-6 border-t border-[var(--line)] pt-5 text-sm text-[var(--muted)]">
              {footerPrompt}{" "}
              <Link
                href={footerLinkHref}
                className="editorial-underline font-semibold text-[var(--ink)]"
              >
                {footerLinkLabel}
              </Link>
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
