"use client";

import { Check, Copy, Link2, Pencil, RotateCcw, Trash2, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import {
  formatTranslationAsPlainText,
  type EffectiveConfidence,
} from "@/src/domain/entities/translation";
import type { HistoryDetailDto } from "@/src/infrastructure/http/problem-details";

interface LyricsReaderProps {
  readonly item: HistoryDetailDto;
  readonly isMutating: boolean;
  readonly onUpdateMetadata: (
    historyId: string,
    title: string,
    artist: string,
    releaseYear: number | null,
  ) => Promise<void>;
  readonly onRetranslate: (item: HistoryDetailDto) => Promise<void>;
  readonly onDelete: (historyId: string) => Promise<void>;
  readonly onNewTranslation: () => void;
}

const CONFIDENCE_LABEL: Record<EffectiveConfidence, string> = {
  high: "Verified",
  medium: "Estimated",
  low: "Unverified",
  manual: "Edited",
};

export function LyricsReader({
  item,
  isMutating,
  onUpdateMetadata,
  onRetranslate,
  onDelete,
  onNewTranslation,
}: LyricsReaderProps) {
  const [copiedText, setCopiedText] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [draftTitle, setDraftTitle] = useState(item.title);
  const [draftArtist, setDraftArtist] = useState(item.artist);
  const [draftYear, setDraftYear] = useState(item.releaseYear ? String(item.releaseYear) : "");
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    setDraftTitle(item.title);
    setDraftArtist(item.artist);
    setDraftYear(item.releaseYear ? String(item.releaseYear) : "");
    setEditing(false);
    setConfirmingDelete(false);
    setEditError(null);
  }, [item.id, item.title, item.artist, item.releaseYear]);

  async function handleCopyText() {
    const plainText = formatTranslationAsPlainText(item);
    try {
      await navigator.clipboard.writeText(plainText);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 2000);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  }

  async function handleCopyShareLink() {
    try {
      const shareUrl = `${window.location.origin}/?tab=lyrics&song=${encodeURIComponent(item.id)}`;
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  }

  async function handleSaveMetadata(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEditError(null);
    if (!draftTitle.trim() || !draftArtist.trim()) {
      setEditError("Song title and artist name are required.");
      return;
    }

    let parsedYear: number | null = null;
    if (draftYear.trim().length > 0) {
      const candidate = Number.parseInt(draftYear.trim(), 10);
      if (
        !/^\d{4}$/.test(draftYear.trim()) ||
        candidate < 1900 ||
        candidate > new Date().getFullYear() + 1
      ) {
        setEditError("Release year must be a valid 4-digit year (e.g. 2000).");
        return;
      }
      parsedYear = candidate;
    }

    try {
      await onUpdateMetadata(item.id, draftTitle.trim(), draftArtist.trim(), parsedYear);
      setEditing(false);
    } catch (error) {
      setEditError(error instanceof Error ? error.message : "Failed to save changes.");
    }
  }

  return (
    <article className="mx-auto w-full max-w-3xl">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <button
          type="button"
          onClick={onNewTranslation}
          className="editorial-underline min-h-11 text-sm font-semibold text-[var(--accent)]"
        >
          New Translation
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyShareLink()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--paper-card)] px-3.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            {copiedLink ? (
              <>
                <Check className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
                <span>Link Copied</span>
              </>
            ) : (
              <>
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Share Link</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void handleCopyText()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--paper-card)] px-3.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            {copiedText ? (
              <>
                <Check className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy Text</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isMutating}
            onClick={() => void onRetranslate(item)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--line)] bg-transparent px-3.5 text-xs font-medium text-[var(--muted)] transition-colors hover:border-[var(--ink)] hover:text-[var(--ink)] disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Retranslate</span>
          </button>

          {confirmingDelete ? (
            <div className="flex items-center gap-1.5 rounded-full border border-[var(--danger)] bg-[var(--danger-soft)] px-3 py-1">
              <span className="text-xs font-medium text-[var(--danger)]">Delete?</span>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => void onDelete(item.id)}
                className="min-h-8 px-1.5 text-xs font-semibold text-[var(--danger)] underline"
              >
                Yes
              </button>
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                className="min-h-8 px-1.5 text-xs text-[var(--muted)]"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              aria-label="Delete song from library"
              onClick={() => setConfirmingDelete(true)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--line)] text-[var(--muted)] transition-colors hover:border-[var(--danger)] hover:text-[var(--danger)]"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <header className="pb-7">
        <div className="font-mono-meta mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.68rem] tracking-[0.04em] text-[var(--muted)] uppercase">
          <span className="inline-flex items-center gap-2">
            <span className="inline-block h-2 w-2 rounded-full bg-[var(--accent)]" aria-hidden="true" />
            {CONFIDENCE_LABEL[item.confidence]}
          </span>
          {item.releaseYear ? (
            <>
              <span aria-hidden="true">·</span>
              <span>Released {item.releaseYear}</span>
            </>
          ) : null}
          <span aria-hidden="true">·</span>
          <span>{item.lineCount} lines</span>
          {item.fromCache ? (
            <>
              <span aria-hidden="true">·</span>
              <span>Library Cache</span>
            </>
          ) : null}
        </div>

        {editing ? (
          <form onSubmit={handleSaveMetadata} className="editorial-panel space-y-4 p-5" noValidate>
            {editError ? (
              <p role="alert" className="text-sm text-[var(--danger)]">
                {editError}
              </p>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-[1fr_1fr_7.5rem]">
              <div>
                <label
                  htmlFor="edit-song-title"
                  className="font-mono-meta block text-[0.68rem] tracking-[0.04em] text-[var(--muted)] uppercase"
                >
                  Song Title
                </label>
                <input
                  id="edit-song-title"
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  className="mt-1.5 min-h-11 w-full rounded border border-[var(--line-strong)] bg-[var(--paper)] px-3 text-sm text-[var(--ink)]"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-song-artist"
                  className="font-mono-meta block text-[0.68rem] tracking-[0.04em] text-[var(--muted)] uppercase"
                >
                  Artist
                </label>
                <input
                  id="edit-song-artist"
                  type="text"
                  value={draftArtist}
                  onChange={(e) => setDraftArtist(e.target.value)}
                  className="mt-1.5 min-h-11 w-full rounded border border-[var(--line-strong)] bg-[var(--paper)] px-3 text-sm text-[var(--ink)]"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-song-year"
                  className="font-mono-meta block text-[0.68rem] tracking-[0.04em] text-[var(--muted)] uppercase"
                >
                  Year
                </label>
                <input
                  id="edit-song-year"
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="2000"
                  value={draftYear}
                  onChange={(e) => setDraftYear(e.target.value.replace(/[^\d]/g, ""))}
                  className="mt-1.5 min-h-11 w-full rounded border border-[var(--line-strong)] bg-[var(--paper)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--muted)]"
                />
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button type="submit" disabled={isMutating} className="pill-primary min-h-10 py-2">
                Save Changes
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setDraftTitle(item.title);
                  setDraftArtist(item.artist);
                  setDraftYear(item.releaseYear ? String(item.releaseYear) : "");
                  setEditError(null);
                }}
                className="inline-flex min-h-10 items-center gap-1 px-2 text-sm text-[var(--muted)] hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div className="flex items-start justify-between gap-4">
            <h1 className="font-editorial m-0 text-[clamp(2.2rem,4vw,3.3rem)] leading-[1.02] font-normal tracking-[-0.04em] text-[var(--ink)]">
              {item.title}
              <span className="sr-only"> - </span>
              <span className="mt-[0.08em] ml-[0.35em] flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <em className="text-[var(--accent)] italic">{item.artist}</em>
                {item.releaseYear ? (
                  <span className="font-mono-meta rounded border border-[var(--line-strong)] bg-[var(--paper-elevated)] px-2 py-0.5 text-[0.78rem] font-normal tracking-[0.04em] text-[var(--muted)] not-italic">
                    {item.releaseYear}
                  </span>
                ) : null}
              </span>
            </h1>

            <button
              type="button"
              aria-label="Edit title, artist, and release year"
              onClick={() => setEditing(true)}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--line)] text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </header>

      <section
        aria-label="Line-by-line lyrics and translation"
        className="border-t border-[var(--line)] py-8"
      >
        <div className="space-y-6">
          {item.translatedLines.map((line) => {
            if (line.kind === "empty") {
              return <div key={line.lineNo} className="h-4" aria-hidden="true" />;
            }

            if (line.kind === "section") {
              return (
                <div key={line.lineNo} className="flex items-center gap-3 pt-4">
                  <span
                    className="inline-block h-2 w-2 rounded-full border border-[var(--accent)]"
                    aria-hidden="true"
                  />
                  <h2 className="font-mono-meta m-0 text-[0.72rem] font-medium tracking-[0.06em] text-[var(--accent)] uppercase">
                    {line.original}
                  </h2>
                </div>
              );
            }

            return (
              <div key={line.lineNo} className="space-y-1 pl-0 sm:pl-5">
                <p className="font-editorial m-0 text-[1.22rem] leading-[1.35] font-normal tracking-[-0.015em] text-[var(--ink)] sm:text-[1.32rem]">
                  {line.original}
                </p>
                <p className="m-0 text-[0.95rem] leading-relaxed text-[var(--muted)]">
                  {line.translation}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="song-meaning-heading" className="editorial-panel mt-4 p-6 sm:p-8">
        <p className="font-mono-meta text-[0.68rem] tracking-[0.04em] text-[var(--muted)] uppercase">
          Narrative Summary
        </p>
        <h2
          id="song-meaning-heading"
          className="font-editorial mt-1.5 text-[1.65rem] leading-tight font-normal tracking-[-0.03em] text-[var(--ink)]"
        >
          Overall <em className="text-[var(--accent)] italic">Song Meaning</em>
        </h2>

        <p className="mt-4 text-[0.96rem] leading-[1.7] text-[var(--ink-secondary)]">
          {item.songMeaning.summary}
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-5">
          {item.songMeaning.emotionalTone ? (
            <span className="font-mono-meta rounded border border-[var(--accent)] bg-[var(--accent-soft)] px-2.5 py-1 text-[0.7rem] text-[var(--accent)]">
              Mood: {item.songMeaning.emotionalTone}
            </span>
          ) : null}

          {item.songMeaning.themes.map((theme) => (
            <span
              key={theme}
              className="rounded border border-[var(--line)] bg-[var(--paper-card)] px-2.5 py-1 text-xs font-medium text-[var(--ink)]"
            >
              {theme}
            </span>
          ))}
        </div>
      </section>
    </article>
  );
}
