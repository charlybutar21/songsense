"use client";

import Link from "next/link";
import type React from "react";
import { ThemeToggle } from "@/src/components/ui/theme-toggle";

interface AuthCardProps {
  readonly heading: string;
  readonly subheading: string;
  readonly footerPrompt: string;
  readonly footerLinkLabel: string;
  readonly footerLinkHref: string;
  readonly children: React.ReactNode;
}

export function AuthCard({
  heading,
  subheading,
  footerPrompt,
  footerLinkLabel,
  footerLinkHref,
  children,
}: AuthCardProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)]">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-5 sm:px-6">
        <Link
          href="/login"
          className="font-editorial text-2xl font-semibold tracking-tight text-[var(--ink-primary)] no-underline"
        >
          SongSense
        </Link>
        <ThemeToggle />
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-4 py-8 sm:px-6">
        <div className="grid w-full max-w-4xl gap-10 lg:grid-cols-[1.05fr_1fr] lg:items-center">
          <section className="space-y-4">
            <h1 className="font-editorial text-3xl leading-tight font-medium tracking-tight text-[var(--ink-primary)] sm:text-4xl">
              Baca terjemahan lirik lagu Barat baris demi baris, lengkap dengan makna ceritanya.
            </h1>
            <p className="max-w-md text-base leading-relaxed text-[var(--ink-secondary)]">
              Tempel lirik lagu favoritmu, lihat judul dan penyanyinya dikenali otomatis, pahami setiap bait dalam bahasa Indonesia yang natural, dan simpan semuanya di riwayat pribadimu.
            </p>
            <div className="max-w-md rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <p className="font-editorial text-base font-semibold text-[var(--ink-primary)]">
                Yellow - Coldplay
              </p>
              <div className="mt-3 space-y-2.5 text-sm">
                <div>
                  <p className="font-editorial text-base text-[var(--ink-primary)]">
                    Look at the stars, look how they shine for you
                  </p>
                  <p className="text-[var(--ink-secondary)]">
                    Lihatlah bintang-bintang itu, lihat betapa terangnya mereka bersinar untukmu
                  </p>
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-8">
            <h2 className="font-editorial text-2xl font-medium text-[var(--ink-primary)]">
              {heading}
            </h2>
            <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">{subheading}</p>

            <div className="mt-6">{children}</div>

            <p className="mt-6 border-t border-[var(--border-subtle)] pt-5 text-center text-sm text-[var(--ink-secondary)]">
              {footerPrompt}{" "}
              <Link
                href={footerLinkHref}
                className="font-semibold text-[var(--accent)] underline underline-offset-4 hover:text-[var(--accent-hover)]"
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
