"use client";

import { Check, Copy, RefreshCw, Sparkles } from "lucide-react";
import { useState } from "react";
import type { MeetingSummary } from "@/src/domain/entities/meeting";

interface MeetingSummaryPanelProps {
  readonly title: string;
  readonly summary: MeetingSummary;
  readonly isRegenerating: boolean;
  readonly onRegenerate: () => void;
}

function formatSummaryPlainText(title: string, summary: MeetingSummary): string {
  const sections: string[] = [`Notulen: ${title}`, "", `Ringkasan:\n${summary.overview}`];

  if (summary.keyPoints.length > 0) {
    sections.push("", "Poin Penting:", ...summary.keyPoints.map((p) => `- ${p}`));
  }
  if (summary.decisions.length > 0) {
    sections.push("", "Keputusan:", ...summary.decisions.map((d) => `- ${d}`));
  }
  if (summary.actionItems.length > 0) {
    sections.push("", "Tindak Lanjut (Action Items):", ...summary.actionItems.map((a) => `- [ ] ${a}`));
  }

  return sections.join("\n");
}

export function MeetingSummaryPanel({
  title,
  summary,
  isRegenerating,
  onRegenerate,
}: MeetingSummaryPanelProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(formatSummaryPlainText(title, summary));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  }

  return (
    <section
      aria-label="Ringkasan AI Meeting"
      className="editorial-panel border border-[var(--line)] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-3.5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="font-editorial text-lg font-normal tracking-[-0.02em] text-[var(--ink)]">
            Ringkasan & Notulen Meeting
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--line-strong)] px-3 text-xs font-medium text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
                <span>Tersalin</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Salin Notulen</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isRegenerating}
            onClick={onRegenerate}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--line-strong)] px-3 text-xs font-medium text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-55"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRegenerating ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>{isRegenerating ? "Memperbarui..." : "Perbarui"}</span>
          </button>
        </div>
      </div>

      <p className="mt-4 text-sm leading-relaxed text-[var(--ink-secondary)]">{summary.overview}</p>

      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        {summary.keyPoints.length > 0 ? (
          <div>
            <p className="font-mono-meta text-[0.66rem] tracking-[0.05em] text-[var(--muted)] uppercase">
              Poin Penting
            </p>
            <ul className="mt-2 space-y-1.5 text-sm text-[var(--ink)]">
              {summary.keyPoints.map((point, index) => (
                <li key={index} className="flex items-start gap-2">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="space-y-4">
          {summary.decisions.length > 0 ? (
            <div>
              <p className="font-mono-meta text-[0.66rem] tracking-[0.05em] text-[var(--muted)] uppercase">
                Keputusan
              </p>
              <ul className="mt-2 space-y-1.5 text-sm text-[var(--ink)]">
                {summary.decisions.map((decision, index) => (
                  <li key={index} className="flex items-start gap-2">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--success)]" />
                    <span>{decision}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {summary.actionItems.length > 0 ? (
            <div>
              <p className="font-mono-meta text-[0.66rem] tracking-[0.05em] text-[var(--muted)] uppercase">
                Tindak Lanjut (Action Items)
              </p>
              <ul className="mt-2 space-y-1.5 text-sm text-[var(--ink)]">
                {summary.actionItems.map((action, index) => (
                  <li key={index} className="flex items-start gap-2">
                    <span className="font-mono-meta mt-0.5 text-xs text-[var(--accent)]">→</span>
                    <span>{action}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
