"use client";

import { Check, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

interface ProgressStage {
  readonly label: string;
  readonly thresholdSeconds: number;
}

const TRANSLATION_STAGES: readonly ProgressStage[] = [
  { label: "Menormalisasi bait dan memeriksa arsip lirik", thresholdSeconds: 0 },
  { label: "Mengenali judul, penyanyi, dan tahun rilis lagu", thresholdSeconds: 1 },
  { label: "Menerjemahkan lirik baris demi baris secara kontekstual", thresholdSeconds: 3 },
  { label: "Merangkum makna keseluruhan cerita lagu", thresholdSeconds: 7 },
];

function formatElapsed(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function TranslationProgressState() {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 500);

    return () => window.clearInterval(timer);
  }, []);

  let activeStageIndex = 0;
  for (let i = 0; i < TRANSLATION_STAGES.length; i += 1) {
    if (elapsedSeconds >= TRANSLATION_STAGES[i]!.thresholdSeconds) {
      activeStageIndex = i;
    }
  }

  // Smoothly approaches 92% while waiting so progress never appears stuck at 0% or falsely hits 100%.
  const progressPercent = Math.min(92, Math.round(16 + (1 - Math.exp(-elapsedSeconds / 6.5)) * 78));

  return (
    <section aria-busy="true" aria-live="polite" className="mx-auto w-full max-w-3xl py-2">
      <div className="editorial-panel p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Loader2
              className="h-4 w-4 text-[var(--accent)] motion-safe:animate-spin"
              aria-hidden="true"
            />
            <p className="font-mono-meta text-[0.7rem] tracking-[0.05em] text-[var(--accent)] uppercase">
              Sedang memproses lirik
            </p>
          </div>
          <span className="font-mono-meta text-xs text-[var(--muted)]">
            {formatElapsed(elapsedSeconds)} · {progressPercent}%
          </span>
        </div>

        <h2 className="font-editorial mt-3 text-[1.65rem] leading-tight font-normal tracking-[-0.03em] text-[var(--ink)]">
          Menyusun terjemahan <em className="text-[var(--accent)] italic">baris demi baris</em>
        </h2>

        <div
          role="progressbar"
          aria-label="Progres penerjemahan lirik"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          className="mt-5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--line)]"
        >
          <div
            className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-500 ease-out"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        <ol className="mt-6 space-y-3 border-t border-[var(--line)] pt-5">
          {TRANSLATION_STAGES.map((stage, index) => {
            const isDone = index < activeStageIndex;
            const isActive = index === activeStageIndex;

            return (
              <li key={stage.label} className="flex items-center gap-3 text-sm">
                <span
                  aria-hidden="true"
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                    isDone
                      ? "border-[var(--success)] bg-[var(--success)] text-white"
                      : isActive
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "border-[var(--line-strong)] text-transparent"
                  }`}
                >
                  {isDone ? (
                    <Check className="h-3 w-3" />
                  ) : isActive ? (
                    <Loader2 className="h-3 w-3 motion-safe:animate-spin" />
                  ) : null}
                </span>

                <span
                  className={
                    isActive
                      ? "font-medium text-[var(--ink)]"
                      : isDone
                        ? "text-[var(--muted)]"
                        : "text-[var(--muted)] opacity-65"
                  }
                >
                  {stage.label}
                </span>
              </li>
            );
          })}
        </ol>

        {elapsedSeconds >= 9 ? (
          <p className="font-mono-meta mt-5 border-t border-[var(--line)] pt-4 text-[0.72rem] text-[var(--muted)]">
            Lirik cukup panjang atau antrean AI sedang sibuk. Tetap di halaman ini, hasil sedang dirapikan...
          </p>
        ) : null}
      </div>

      <div className="mt-8 space-y-6 opacity-60" aria-hidden="true">
        {[1, 2, 3].map((group) => (
          <div key={group} className="space-y-2.5 pl-0 sm:pl-5">
            <div className="skeleton-bar h-5 w-4/5" />
            <div className="skeleton-bar h-4 w-3/4" />
          </div>
        ))}
      </div>
    </section>
  );
}

export function ReadingSkeleton({ label }: { readonly label: string }) {
  return (
    <section aria-busy="true" aria-live="polite" className="mx-auto w-full max-w-3xl py-2">
      <div className="flex items-center gap-2">
        <Loader2
          className="h-3.5 w-3.5 text-[var(--accent)] motion-safe:animate-spin"
          aria-hidden="true"
        />
        <p className="font-mono-meta text-xs tracking-wide text-[var(--muted)]">{label}</p>
      </div>

      <div className="mt-6 border-b border-[var(--line)] pb-6">
        <div className="skeleton-bar h-10 w-3/5" />
        <div className="skeleton-bar mt-3 ml-8 h-9 w-2/5" />
      </div>

      <div className="mt-8 space-y-7">
        {[1, 2, 3, 4].map((group) => (
          <div key={group} className="space-y-2.5">
            <div className="skeleton-bar h-5 w-4/5" />
            <div className="skeleton-bar h-4 w-3/4" />
          </div>
        ))}
      </div>

      <div className="editorial-panel mt-12 p-7">
        <div className="skeleton-bar h-6 w-1/2 bg-[var(--paper)]" />
        <div className="skeleton-bar mt-4 h-4 w-full bg-[var(--paper)]" />
        <div className="skeleton-bar mt-2 h-4 w-5/6 bg-[var(--paper)]" />
      </div>
    </section>
  );
}

export function HistoryListSkeleton() {
  return (
    <div aria-busy="true" aria-label="Memuat riwayat lagu" className="space-y-3 px-2 py-2">
      {[1, 2, 3, 4, 5].map((item) => (
        <div key={item} className="border-b border-[var(--line)] pb-3">
          <div className="skeleton-bar h-4 w-3/4" />
          <div className="skeleton-bar mt-2 h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}
