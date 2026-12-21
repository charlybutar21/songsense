"use client";

import { Plus, Search, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { HistoryListSkeleton } from "@/src/components/ui/reading-skeleton";
import type { HistorySummaryDto } from "@/src/infrastructure/http/problem-details";

interface HistorySidebarProps {
  readonly items: readonly HistorySummaryDto[];
  readonly activeId: string | null;
  readonly searchQuery: string;
  readonly isLoading: boolean;
  readonly errorMessage: string | null;
  readonly hasMore: boolean;
  readonly mobileOpen: boolean;
  readonly onSearchChange: (q: string) => void;
  readonly onSelectItem: (id: string) => void;
  readonly onCreateNew: () => void;
  readonly onLoadMore: () => void;
  readonly onRetryLoad: () => void;
  readonly onCloseMobile: () => void;
}

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export function HistorySidebar({
  items,
  activeId,
  searchQuery,
  isLoading,
  errorMessage,
  hasMore,
  mobileOpen,
  onSearchChange,
  onSelectItem,
  onCreateNew,
  onLoadMore,
  onRetryLoad,
  onCloseMobile,
}: HistorySidebarProps) {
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
    <div className="flex h-full flex-col bg-[var(--bg-surface)]">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3.5">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Riwayat Baca
          </p>
          <p className="text-xs text-[var(--ink-muted)]">{items.length} lagu tersimpan</p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onCreateNew();
              onCloseMobile();
            }}
            aria-label="Buat terjemahan baru"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Baru</span>
          </button>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onCloseMobile}
            aria-label="Tutup panel riwayat"
            className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--ink-secondary)] lg:hidden"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="border-b border-[var(--border-subtle)] p-3">
        <label htmlFor="history-search-input" className="sr-only">
          Cari judul, penyanyi, atau potongan lirik
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
            aria-hidden="true"
          />
          <input
            id="history-search-input"
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Cari judul, penyanyi, lirik..."
            className="min-h-11 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2 pr-3 pl-9 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
          />
        </div>
      </div>

      <nav aria-label="Daftar riwayat terjemahan" className="flex-1 overflow-y-auto p-2.5">
        {errorMessage ? (
          <div
            role="alert"
            className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] p-3 text-xs text-[var(--danger)]"
          >
            <p>{errorMessage}</p>
            <button
              type="button"
              onClick={onRetryLoad}
              className="mt-2 font-semibold underline"
            >
              Coba muat ulang
            </button>
          </div>
        ) : isLoading && items.length === 0 ? (
          <HistoryListSkeleton />
        ) : items.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <p className="text-sm font-medium text-[var(--ink-primary)]">
              {searchQuery.trim()
                ? "Tidak ada lagu yang cocok"
                : "Belum ada lirik tersimpan"}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-muted)]">
              {searchQuery.trim()
                ? "Coba kata kunci judul atau nama penyanyi lain."
                : "Tempel lirik lagu pertamamu dan hasil terjemahannya akan otomatis tersimpan di sini."}
            </p>
          </div>
        ) : (
          <ul className="space-y-1.5">
            {items.map((item) => {
              const isActive = item.id === activeId;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => {
                      onSelectItem(item.id);
                      onCloseMobile();
                    }}
                    className={`w-full rounded-lg px-3 py-3 text-left transition-colors ${
                      isActive
                        ? "border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink-primary)]"
                        : "border border-transparent hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    <p
                      className={`truncate font-editorial text-[0.98rem] ${
                        isActive ? "font-semibold" : "font-medium"
                      } text-[var(--ink-primary)]`}
                    >
                      {item.title}
                    </p>
                    <div className="mt-0.5 flex items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
                      <span className="truncate">{item.artist}</span>
                      <span className="shrink-0">{formatShortDate(item.updatedAt)}</span>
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
            className="mt-3 min-h-11 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-semibold text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            Muat lebih banyak
          </button>
        ) : null}
      </nav>
    </div>
  );

  return (
    <>
      <aside className="hidden w-72 shrink-0 border-r border-[var(--border-subtle)] lg:block xl:w-80">
        <div className="sticky top-16 h-[calc(100dvh-4rem)]">{content}</div>
      </aside>

      {mobileOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Riwayat terjemahan lagu"
          className="fixed inset-0 z-50 flex lg:hidden"
        >
          <div className="w-80 max-w-[85vw] shadow-xl">{content}</div>
          <button
            type="button"
            aria-label="Tutup riwayat"
            onClick={onCloseMobile}
            className="flex-1 bg-black/40"
          />
        </div>
      ) : null}
    </>
  );
}
