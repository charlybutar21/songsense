"use client";

import { Plus, Search, Sparkles, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { HistoryListSkeleton } from "@/src/components/ui/reading-skeleton";
import { getLanguageDisplayName } from "@/src/domain/entities/meeting";
import type { MeetingSessionSummaryDto } from "@/src/infrastructure/http/meeting-dtos";

interface MeetingHistorySidebarProps {
  readonly items: readonly MeetingSessionSummaryDto[];
  readonly activeId: string | null;
  readonly searchQuery: string;
  readonly isLoading: boolean;
  readonly errorMessage: string | null;
  readonly hasMore: boolean;
  readonly mobileOpen: boolean;
  readonly onSearchChange: (q: string) => void;
  readonly onSelectSession: (id: string) => void;
  readonly onCreateNew: () => void;
  readonly onLoadMore: () => void;
  readonly onRetryLoad: () => void;
  readonly onCloseMobile: () => void;
}

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
    })
      .format(new Date(iso))
      .toUpperCase();
  } catch {
    return "";
  }
}

export function MeetingHistorySidebar({
  items,
  activeId,
  searchQuery,
  isLoading,
  errorMessage,
  hasMore,
  mobileOpen,
  onSearchChange,
  onSelectSession,
  onCreateNew,
  onLoadMore,
  onRetryLoad,
  onCloseMobile,
}: MeetingHistorySidebarProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!mobileOpen) return;
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onCloseMobile();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const content = (
    <div className="flex h-full flex-col bg-[var(--paper-elevated)]">
      <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-4">
        <div>
          <p className="font-mono-meta text-[0.68rem] tracking-[0.06em] text-[var(--muted)] uppercase">
            Live Archive
          </p>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            {items.length} {items.length === 1 ? "session" : "sessions"}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onCreateNew();
              onCloseMobile();
            }}
            aria-label="New Live Translate session"
            className="pill-primary min-h-9 px-3.5 py-1.5 text-xs"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New</span>
          </button>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onCloseMobile}
            aria-label="Close Live Archive"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--line)] text-[var(--ink)] lg:hidden"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="border-b border-[var(--line)] p-3.5">
        <label htmlFor="meeting-search-input" className="sr-only">
          Search Live Translate sessions
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
            aria-hidden="true"
          />
          <input
            id="meeting-search-input"
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search sessions..."
            className="min-h-10 w-full rounded border border-[var(--line-strong)] bg-[var(--paper)] py-2 pr-3 pl-9 text-sm text-[var(--ink)] placeholder:text-[var(--muted)]"
          />
        </div>
      </div>

      <nav aria-label="Live Translate sessions" className="flex-1 overflow-y-auto px-3 py-3">
        {errorMessage ? (
          <div
            role="alert"
            className="rounded border border-[var(--danger)] bg-[var(--danger-soft)] p-3 text-xs text-[var(--danger)]"
          >
            <p>{errorMessage}</p>
            <button type="button" onClick={onRetryLoad} className="mt-2 font-semibold underline">
              Retry
            </button>
          </div>
        ) : isLoading && items.length === 0 ? (
          <HistoryListSkeleton />
        ) : items.length === 0 ? (
          <div className="px-2 py-8">
            <p className="font-editorial text-base text-[var(--ink)]">
              {searchQuery.trim() ? "No matching sessions" : "No sessions yet"}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted)]">
              {searchQuery.trim()
                ? "Try a different session title keyword."
                : "Click Start Listening to create a new session and save transcripts here automatically."}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {items.map((item) => {
              const isActive = item.id === activeId;
              return (
                <li key={item.id} className="py-1">
                  <button
                    type="button"
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => {
                      onSelectSession(item.id);
                      onCloseMobile();
                    }}
                    className={`group flex w-full items-start gap-2.5 rounded px-2.5 py-2.5 text-left transition-colors ${
                      isActive
                        ? "bg-[var(--paper)] text-[var(--ink)]"
                        : "hover:bg-[var(--paper-hover)]"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-2 h-2 w-2 shrink-0 rounded-full ${
                        isActive
                          ? "bg-[var(--accent)]"
                          : "border border-[var(--line-strong)] group-hover:border-[var(--accent)]"
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p
                          className={`truncate font-editorial text-[0.98rem] leading-snug ${
                            isActive ? "text-[var(--accent)]" : "text-[var(--ink)]"
                          }`}
                        >
                          {item.title}
                        </p>
                        {item.hasSummary ? (
                          <Sparkles
                            className="h-3 w-3 shrink-0 text-[var(--accent)]"
                            aria-label="Has AI summary"
                          />
                        ) : null}
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <span className="truncate text-xs text-[var(--muted)]">
                          {getLanguageDisplayName(item.sourceLang)}{" "}
                          {item.directionMode === "two_way" ? "↔" : "→"}{" "}
                          {getLanguageDisplayName(item.targetLang)} · {item.segmentCount}{" "}
                          {item.segmentCount === 1 ? "line" : "lines"}
                        </span>
                        <span className="font-mono-meta shrink-0 text-[0.62rem] text-[var(--muted)]">
                          {formatShortDate(item.updatedAt)}
                        </span>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {hasMore && !isLoading ? (
          <button
            type="button"
            onClick={onLoadMore}
            className="editorial-underline mt-4 min-h-10 w-full text-center text-xs font-semibold text-[var(--accent)]"
          >
            Load more
          </button>
        ) : null}
      </nav>
    </div>
  );

  return (
    <>
      <aside className="hidden w-72 shrink-0 border-r border-[var(--line)] lg:block xl:w-80">
        <div className="sticky top-[4.5rem] h-[calc(100dvh-4.5rem)]">{content}</div>
      </aside>

      {mobileOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Live Translate archive"
          className="fixed inset-0 z-50 flex lg:hidden"
        >
          <div className="w-80 max-w-[85vw] border-r border-[var(--line)]">{content}</div>
          <button
            type="button"
            aria-label="Close archive"
            onClick={onCloseMobile}
            className="flex-1 bg-black/45"
          />
        </div>
      ) : null}
    </>
  );
}
