"use client";

import { Check, Copy, Pencil, RotateCcw, Trash2, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import {
  formatTranslationAsPlainText,
  type EffectiveConfidence,
} from "@/src/domain/entities/translation";
import type { HistoryDetailDto } from "@/src/infrastructure/http/problem-details";

interface LyricsReaderProps {
  readonly item: HistoryDetailDto;
  readonly isMutating: boolean;
  readonly onUpdateMetadata: (historyId: string, title: string, artist: string) => Promise<void>;
  readonly onRetranslate: (item: HistoryDetailDto) => Promise<void>;
  readonly onDelete: (historyId: string) => Promise<void>;
  readonly onNewTranslation: () => void;
}

const CONFIDENCE_LABEL: Record<EffectiveConfidence, string> = {
  high: "Teridentifikasi",
  medium: "Perkiraan judul",
  low: "Belum dikenali pasti",
  manual: "Diedit manual",
};

export function LyricsReader({
  item,
  isMutating,
  onUpdateMetadata,
  onRetranslate,
  onDelete,
  onNewTranslation,
}: LyricsReaderProps) {
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [draftTitle, setDraftTitle] = useState(item.title);
  const [draftArtist, setDraftArtist] = useState(item.artist);
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    setDraftTitle(item.title);
    setDraftArtist(item.artist);
    setEditing(false);
    setConfirmingDelete(false);
    setEditError(null);
  }, [item.id, item.title, item.artist]);

  async function handleCopy() {
    const plainText = formatTranslationAsPlainText(item);
    try {
      await navigator.clipboard.writeText(plainText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  }

  async function handleSaveMetadata(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEditError(null);
    if (!draftTitle.trim() || !draftArtist.trim()) {
      setEditError("Judul lagu dan nama penyanyi wajib diisi.");
      return;
    }

    try {
      await onUpdateMetadata(item.id, draftTitle.trim(), draftArtist.trim());
      setEditing(false);
    } catch (error) {
      setEditError(error instanceof Error ? error.message : "Gagal menyimpan perubahan.");
    }
  }

  return (
    <article className="mx-auto w-full max-w-2xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onNewTranslation}
          className="inline-flex min-h-11 items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
        >
          Terjemahkan lagu baru
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-sm font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-hover)]"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-[var(--success)]" aria-hidden="true" />
                <span>Tersalin</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" aria-hidden="true" />
                <span>Salin teks rapi</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isMutating}
            onClick={() => void onRetranslate(item)}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Terjemahkan ulang</span>
          </button>

          {confirmingDelete ? (
            <div className="flex items-center gap-1.5 rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] px-2.5 py-1">
              <span className="text-xs font-medium text-[var(--danger)]">Hapus?</span>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => void onDelete(item.id)}
                className="min-h-9 rounded px-2 text-xs font-semibold text-[var(--danger)] underline"
              >
                Ya
              </button>
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                className="min-h-9 rounded px-2 text-xs font-medium text-[var(--ink-secondary)]"
              >
                Batal
              </button>
            </div>
          ) : (
            <button
              type="button"
              aria-label="Hapus dari riwayat"
              onClick={() => setConfirmingDelete(true)}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-muted)] transition-colors hover:border-[var(--danger)] hover:text-[var(--danger)]"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-8 sm:px-10 sm:py-10">
        <header className="border-b border-[var(--border-subtle)] pb-6">
          {editing ? (
            <form onSubmit={handleSaveMetadata} className="space-y-3" noValidate>
              {editError ? (
                <p role="alert" className="text-sm text-[var(--danger)]">
                  {editError}
                </p>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="edit-song-title"
                    className="block text-xs font-semibold text-[var(--ink-secondary)]"
                  >
                    Judul lagu
                  </label>
                  <input
                    id="edit-song-title"
                    type="text"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    className="mt-1 min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--ink-primary)]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-song-artist"
                    className="block text-xs font-semibold text-[var(--ink-secondary)]"
                  >
                    Nama penyanyi
                  </label>
                  <input
                    id="edit-song-artist"
                    type="text"
                    value={draftArtist}
                    onChange={(e) => setDraftArtist(e.target.value)}
                    className="mt-1 min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--ink-primary)]"
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={isMutating}
                  className="inline-flex min-h-10 items-center rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                >
                  Simpan
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setDraftTitle(item.title);
                    setDraftArtist(item.artist);
                    setEditError(null);
                  }}
                  className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-3 text-sm text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  Batal
                </button>
              </div>
            </form>
          ) : (
            <div className="flex items-start justify-between gap-4">
              <div>
                <h1 className="font-editorial text-2xl leading-snug font-semibold tracking-tight text-[var(--ink-primary)] sm:text-3xl">
                  {item.title} - {item.artist}
                </h1>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--ink-muted)]">
                  <span>{CONFIDENCE_LABEL[item.confidence]}</span>
                  <span aria-hidden="true">·</span>
                  <span>{item.lineCount} baris lirik</span>
                  {item.fromCache ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Dimuat dari arsip</span>
                    </>
                  ) : null}
                </div>
              </div>

              <button
                type="button"
                aria-label="Edit judul dan penyanyi"
                onClick={() => setEditing(true)}
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--ink-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </header>

        <section aria-label="Lirik dan terjemahan baris per baris" className="mt-8 space-y-5">
          {item.translatedLines.map((line) => {
            if (line.kind === "empty") {
              return <div key={line.lineNo} className="h-3" aria-hidden="true" />;
            }

            if (line.kind === "section") {
              return (
                <h2
                  key={line.lineNo}
                  className="pt-3 text-xs font-semibold tracking-wider text-[var(--accent)] uppercase"
                >
                  {line.original}
                </h2>
              );
            }

            return (
              <div key={line.lineNo} className="space-y-1">
                <p className="font-editorial text-lg leading-snug font-medium text-[var(--ink-primary)] sm:text-[1.2rem]">
                  {line.original}
                </p>
                <p className="text-[0.95rem] leading-relaxed text-[var(--ink-secondary)]">
                  {line.translation}
                </p>
              </div>
            );
          })}
        </section>

        <section
          aria-labelledby="song-meaning-heading"
          className="mt-12 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-6"
        >
          <h2
            id="song-meaning-heading"
            className="font-editorial text-xl font-semibold text-[var(--ink-primary)]"
          >
            Makna Keseluruhan Cerita Lagu
          </h2>

          <p className="mt-3 text-[0.95rem] leading-relaxed text-[var(--ink-primary)]">
            {item.songMeaning.summary}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {item.songMeaning.emotionalTone ? (
              <span className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)]">
                Nuansa: {item.songMeaning.emotionalTone}
              </span>
            ) : null}

            {item.songMeaning.themes.map((theme) => (
              <span
                key={theme}
                className="rounded-md bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)]"
              >
                {theme}
              </span>
            ))}
          </div>
        </section>
      </div>
    </article>
  );
}
