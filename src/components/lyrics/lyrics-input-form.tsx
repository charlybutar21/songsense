"use client";

import { useMemo, useState, type FormEvent, type KeyboardEvent } from "react";
import { LYRICS_LIMITS } from "@/src/domain/value-objects/normalized-lyrics";

interface LyricsInputFormProps {
  readonly isSubmitting: boolean;
  readonly errorMessage: string | null;
  readonly onSubmitLyrics: (rawLyrics: string) => Promise<void>;
}

export function LyricsInputForm({
  isSubmitting,
  errorMessage,
  onSubmitLyrics,
}: LyricsInputFormProps) {
  const [rawLyrics, setRawLyrics] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const stats = useMemo(() => {
    const trimmed = rawLyrics.trim();
    if (!trimmed) return { lines: 0, chars: 0 };
    const nonEmptyLines = trimmed
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !/^\[.+\]$/.test(line)).length;
    return { lines: nonEmptyLines, chars: trimmed.length };
  }, [rawLyrics]);

  async function submitCurrent() {
    setLocalError(null);
    if (stats.lines < LYRICS_LIMITS.MIN_LYRIC_LINES) {
      setLocalError(
        `Tempel minimal ${LYRICS_LIMITS.MIN_LYRIC_LINES} baris lirik lagu agar terjemahan dan maknanya akurat.`,
      );
      return;
    }
    if (stats.chars > LYRICS_LIMITS.MAX_RAW_CHARS) {
      setLocalError(
        `Lirik melebihi batas ${LYRICS_LIMITS.MAX_RAW_CHARS.toLocaleString("id-ID")} karakter.`,
      );
      return;
    }

    await onSubmitLyrics(rawLyrics);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await submitCurrent();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && !isSubmitting) {
      event.preventDefault();
      void submitCurrent();
    }
  }

  const displayError = localError ?? errorMessage;

  return (
    <section className="mx-auto w-full max-w-2xl">
      <div className="mb-6">
        <h1 className="font-editorial text-3xl font-medium tracking-tight text-[var(--ink-primary)] sm:text-4xl">
          Terjemahkan lirik lagu
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
          Tempel lirik lagu berbahasa Inggris di bawah ini. Judul, nama penyanyi, terjemahan bahasa Indonesia baris per baris, dan makna cerita lagunya akan disusun otomatis dan disimpan ke riwayatmu.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6"
        noValidate
      >
        {displayError ? (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
          >
            {displayError}
          </div>
        ) : null}

        <div className="flex items-baseline justify-between gap-2">
          <label
            htmlFor="lyrics-textarea"
            className="text-sm font-semibold text-[var(--ink-primary)]"
          >
            Lirik lagu (Inggris)
          </label>
          <span className="text-xs text-[var(--ink-muted)]">
            {stats.lines} baris ({stats.chars.toLocaleString("id-ID")} /{" "}
            {LYRICS_LIMITS.MAX_RAW_CHARS.toLocaleString("id-ID")} karakter)
          </span>
        </div>

        <textarea
          id="lyrics-textarea"
          name="rawLyrics"
          rows={13}
          disabled={isSubmitting}
          value={rawLyrics}
          onChange={(e) => {
            setRawLyrics(e.target.value);
            if (localError) setLocalError(null);
          }}
          onKeyDown={handleKeyDown}
          placeholder={`Tempel lirik lagu di sini...\n\n[Verse 1]\nLook at the stars\nLook how they shine for you`}
          className="mt-2.5 w-full resize-y rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-4 font-editorial text-base leading-relaxed text-[var(--ink-primary)] placeholder:font-sans placeholder:text-sm placeholder:text-[var(--ink-muted)]"
        />

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[var(--ink-muted)]">
            Label seperti [Verse 1] atau [Chorus] tetap dipertahankan. Tekan Ctrl+Enter untuk langsung memproses.
          </p>

          <div className="flex items-center gap-2.5">
            {rawLyrics.length > 0 ? (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setRawLyrics("");
                  setLocalError(null);
                }}
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[var(--border-subtle)] px-4 text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              >
                Bersihkan
              </button>
            ) : null}

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {isSubmitting ? "Memproses lirik..." : "Terjemahkan Lirik"}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
