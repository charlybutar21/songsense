"use client";

import { Check, Copy, Mic, MonitorSpeaker, Radio } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getLanguageDisplayName, type MeetingAudioSource } from "@/src/domain/entities/meeting";
import type { MeetingSegmentDto } from "@/src/infrastructure/http/meeting-dtos";

interface TranscriptFeedProps {
  readonly segments: readonly MeetingSegmentDto[];
  readonly showPinyin: boolean;
  readonly pendingCount: number;
  readonly isListening: boolean;
  readonly interimText?: string;
}

function formatTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

function formatSourceLabel(source: MeetingAudioSource): string {
  switch (source) {
    case "tab":
      return "Audio Tab";
    case "mixed":
      return "Mic + Tab";
    default:
      return "Mikrofon";
  }
}

function SourceIcon({ source }: { readonly source: MeetingAudioSource }) {
  if (source === "tab") {
    return <MonitorSpeaker className="h-3 w-3" aria-hidden="true" />;
  }
  if (source === "mixed") {
    return <Radio className="h-3 w-3" aria-hidden="true" />;
  }
  return <Mic className="h-3 w-3" aria-hidden="true" />;
}

export function TranscriptFeed({
  segments,
  showPinyin,
  pendingCount,
  isListening,
  interimText = "",
}: TranscriptFeedProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const prevCountRef = useRef(0);

  useEffect(() => {
    const total = segments.length + (pendingCount > 0 ? 1 : 0) + (interimText ? 1 : 0);
    if (total > prevCountRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
    prevCountRef.current = total;
  }, [segments.length, pendingCount, interimText]);

  async function handleCopySegment(segment: MeetingSegmentDto) {
    const lines = [
      segment.translatedText,
      segment.originalText,
      showPinyin && segment.romanization ? segment.romanization : null,
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedId(segment.id);
      setTimeout(() => setCopiedId((prev) => (prev === segment.id ? null : prev)), 1600);
    } catch {
      // Ignore clipboard failures
    }
  }

  if (segments.length === 0 && pendingCount === 0 && !interimText) {
    return (
      <div className="editorial-sheet flex flex-col items-center justify-center px-6 py-14 text-center">
        <p className="font-editorial text-xl font-normal tracking-[-0.02em] text-[var(--ink)]">
          {isListening
            ? "Sedang mendengarkan percakapan..."
            : "Transkrip & terjemahan live akan muncul di sini"}
        </p>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-[var(--muted)]">
          {isListening
            ? "Begitu pembicara mulai berbicara lalu jeda sejenak, VoiceSense otomatis merekam dan menampilkan terjemahannya secara berurutan."
            : "Pilih sumber audio (Mikrofon untuk ruangan atau Audio Tab untuk Zoom/Google Meet/Teams), pilih pasangan bahasa, lalu klik Mulai Mendengarkan."}
        </p>
      </div>
    );
  }

  return (
    <section aria-label="Transkrip terjemahan langsung" aria-live="polite" className="space-y-3.5">
      {segments.map((segment) => {
        const isMandarinOrigin = segment.detectedLang.toLowerCase().startsWith("zh");
        return (
          <article
            key={segment.id}
            className="editorial-sheet px-5 py-4 transition-colors sm:px-6 sm:py-5"
          >
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono-meta text-[0.68rem] font-medium text-[var(--muted)]">
                  #{segment.sequenceNo}
                </span>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[0.68rem] font-semibold ${
                    isMandarinOrigin
                      ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "bg-[var(--paper-elevated)] text-[var(--ink-secondary)]"
                  }`}
                >
                  {getLanguageDisplayName(segment.detectedLang)}
                </span>
                <span className="inline-flex items-center gap-1 text-[0.68rem] text-[var(--muted)]">
                  <SourceIcon source={segment.audioSource} />
                  {formatSourceLabel(segment.audioSource)}
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <span className="font-mono-meta text-[0.66rem] text-[var(--muted)]">
                  {formatTime(segment.createdAt)}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopySegment(segment)}
                  aria-label={`Salin ucapan nomor ${segment.sequenceNo}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--line)] text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  {copiedId === segment.id ? (
                    <Check className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <p className="text-[1.06rem] leading-relaxed font-medium text-[var(--ink)] sm:text-[1.12rem]">
              {segment.translatedText}
            </p>

            <div className="mt-3 border-t border-[var(--line)] pt-2.5">
              <p className="font-editorial text-[0.95rem] leading-relaxed text-[var(--ink-secondary)]">
                {segment.originalText}
              </p>
              {showPinyin && segment.romanization ? (
                <p className="font-mono-meta mt-1 text-[0.74rem] leading-relaxed text-[var(--muted)]">
                  {segment.romanization}
                </p>
              ) : null}
            </div>
          </article>
        );
      })}

      {interimText ? (
        <div
          aria-live="polite"
          className="editorial-sheet border-[var(--accent)]/40 bg-[var(--accent-soft)] px-5 py-4 sm:px-6"
        >
          <p className="font-mono-meta text-[0.66rem] tracking-[0.05em] text-[var(--accent)] uppercase">
            Mendengarkan langsung...
          </p>
          <p className="font-editorial mt-1.5 text-base leading-relaxed text-[var(--ink)]">
            {interimText}
          </p>
        </div>
      ) : null}

      {pendingCount > 0 ? (
        <div
          aria-busy="true"
          className="editorial-sheet border-dashed px-5 py-4 sm:px-6 sm:py-5"
        >
          <p className="font-mono-meta text-[0.68rem] tracking-[0.04em] text-[var(--accent)] uppercase">
            Menerjemahkan {pendingCount} segmen suara...
          </p>
          <div className="mt-3 space-y-2.5">
            <div className="skeleton-bar h-4 w-5/6" />
            <div className="skeleton-bar h-3.5 w-3/5" />
          </div>
        </div>
      ) : null}

      <div ref={bottomRef} />
    </section>
  );
}
