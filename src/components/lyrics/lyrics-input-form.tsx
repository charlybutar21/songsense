"use client";

import { RotateCw } from "lucide-react";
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
        `Paste at least ${LYRICS_LIMITS.MIN_LYRIC_LINES} lines of lyrics for an accurate translation and meaning summary.`,
      );
      return;
    }
    if (stats.chars > LYRICS_LIMITS.MAX_RAW_CHARS) {
      setLocalError(
        `Lyrics exceed the ${LYRICS_LIMITS.MAX_RAW_CHARS.toLocaleString("en-US")} character limit.`,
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
    <section className="mx-auto w-full max-w-3xl">
      <div className="mb-8">
        <p className="font-mono-meta mb-2 text-[0.68rem] tracking-[0.04em] text-[var(--muted)] uppercase">
          Translation &amp; Meaning
        </p>
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(14rem,19rem)] md:items-end md:gap-8">
          <h1 className="font-editorial m-0 text-[clamp(2.35rem,4vw,3.45rem)] leading-[0.98] font-normal tracking-[-0.045em] text-[var(--ink)]">
            Translate
            <em className="mt-[0.06em] ml-[0.45em] block text-[var(--accent)] italic">
              song lyrics
            </em>
          </h1>
          <p className="m-0 border-l-2 border-[var(--line)] pl-4 text-[0.84rem] leading-relaxed text-[var(--muted)]">
            Auto-detects song title, artist, and year, translates line by line into Indonesian, and
            publishes to the shared library.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="editorial-panel p-5 sm:p-7" noValidate>
        {displayError ? (
          <div
            role="alert"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
          >
            <span>{displayError}</span>
            {rawLyrics.trim().length > 0 && !localError ? (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void submitCurrent()}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--danger)] px-3 text-xs font-semibold text-[var(--danger)] transition-colors hover:bg-[var(--danger)] hover:text-white"
              >
                <RotateCw className="h-3 w-3" aria-hidden="true" />
                <span>Try Again</span>
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <label
            htmlFor="lyrics-textarea"
            className="font-mono-meta text-[0.7rem] tracking-[0.04em] text-[var(--muted)] uppercase"
          >
            Song Lyrics (English)
          </label>
          <span className="font-mono-meta text-[0.68rem] text-[var(--muted)]">
            {stats.lines} lines · {stats.chars.toLocaleString("en-US")} /{" "}
            {LYRICS_LIMITS.MAX_RAW_CHARS.toLocaleString("en-US")} chars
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
          placeholder={`Paste English song lyrics here...\n\n[Verse 1]\nLook at the stars\nLook how they shine for you`}
          className="font-editorial mt-3 w-full resize-y rounded border border-[var(--line-strong)] bg-[var(--paper)] p-4 text-[1.05rem] leading-relaxed text-[var(--ink)] placeholder:font-sans placeholder:text-sm placeholder:text-[var(--muted)]"
        />

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--line)] pt-4">
          <p className="font-mono-meta text-[0.68rem] text-[var(--muted)]">
            [Verse] / [Chorus] tags are preserved · Ctrl+Enter to translate
          </p>

          <div className="flex items-center gap-4">
            {rawLyrics.length > 0 ? (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setRawLyrics("");
                  setLocalError(null);
                }}
                className="editorial-underline min-h-11 px-1 text-sm font-semibold text-[var(--muted)]"
              >
                Clear
              </button>
            ) : null}

            <button type="submit" disabled={isSubmitting} className="pill-primary">
              {isSubmitting ? "Translating..." : "Translate Lyrics"}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
