"use client";

import {
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  List,
  Plus,
  Search,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { HistoryListSkeleton } from "@/src/components/ui/reading-skeleton";
import {
  AUTO_COLLAPSE_ARTIST_THRESHOLD,
  DEFAULT_PER_ARTIST_VISIBLE_CAP,
  groupHistoryByArtist,
  HISTORY_PAGE_SIZE_OPTIONS,
  HISTORY_SORT_OPTIONS,
  sortHistoryItems,
  type HistoryPageSize,
  type HistorySortOption,
  type HistoryViewMode,
} from "@/src/domain/services/history-organizer.service";
import type { HistorySummaryDto } from "@/src/infrastructure/http/problem-details";

interface HistorySidebarProps {
  readonly items: readonly HistorySummaryDto[];
  readonly totalCount: number;
  readonly activeId: string | null;
  readonly searchQuery: string;
  readonly sortBy: HistorySortOption;
  readonly viewMode: HistoryViewMode;
  readonly pageSize: HistoryPageSize;
  readonly isLoading: boolean;
  readonly errorMessage: string | null;
  readonly hasMore: boolean;
  readonly mobileOpen: boolean;
  readonly onSearchChange: (q: string) => void;
  readonly onSortChange: (sort: HistorySortOption) => void;
  readonly onViewModeChange: (view: HistoryViewMode) => void;
  readonly onPageSizeChange: (size: HistoryPageSize) => void;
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
    })
      .format(new Date(iso))
      .toUpperCase();
  } catch {
    return "";
  }
}

export function HistorySidebar({
  items,
  totalCount,
  activeId,
  searchQuery,
  sortBy,
  viewMode,
  pageSize,
  isLoading,
  errorMessage,
  hasMore,
  mobileOpen,
  onSearchChange,
  onSortChange,
  onViewModeChange,
  onPageSizeChange,
  onSelectItem,
  onCreateNew,
  onLoadMore,
  onRetryLoad,
  onCloseMobile,
}: HistorySidebarProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const [groupOverrides, setGroupOverrides] = useState<Record<string, boolean>>({});
  const [expandedArtistCaps, setExpandedArtistCaps] = useState<Record<string, boolean>>({});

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

  const sortedFlatItems = useMemo(() => sortHistoryItems(items, sortBy), [items, sortBy]);
  const artistGroups = useMemo(() => groupHistoryByArtist(items, sortBy), [items, sortBy]);

  const isSearching = searchQuery.trim().length > 0;
  const shouldAutoCollapse = !isSearching && artistGroups.length > AUTO_COLLAPSE_ARTIST_THRESHOLD;

  function isGroupExpanded(artistKey: string, index: number, containsActive: boolean): boolean {
    if (isSearching) return true;
    const override = groupOverrides[artistKey];
    if (override !== undefined) return override;
    if (containsActive) return true;
    if (!shouldAutoCollapse) return true;
    return index < 3;
  }

  function toggleGroup(artistKey: string, currentlyExpanded: boolean) {
    setGroupOverrides((prev) => ({ ...prev, [artistKey]: !currentlyExpanded }));
  }

  const allGroupsExpanded = artistGroups.every((group, idx) =>
    isGroupExpanded(
      group.artistKey,
      idx,
      group.items.some((item) => item.id === activeId),
    ),
  );

  function handleToggleAllGroups() {
    const targetOpen = !allGroupsExpanded;
    const nextOverrides: Record<string, boolean> = {};
    for (const group of artistGroups) {
      nextOverrides[group.artistKey] = targetOpen;
    }
    setGroupOverrides(nextOverrides);
  }

  const effectiveTotal = Math.max(totalCount, items.length);
  const remainingCount = Math.max(0, effectiveTotal - items.length);
  const nextBatchSize = Math.min(pageSize, remainingCount || pageSize);

  function renderSongRow(item: HistorySummaryDto, hideArtist: boolean) {
    const isActive = item.id === activeId;
    return (
      <li key={item.id} className="py-0.5">
        <button
          type="button"
          aria-current={isActive ? "page" : undefined}
          onClick={() => {
            onSelectItem(item.id);
            onCloseMobile();
          }}
          className={`group flex w-full items-start gap-2.5 rounded px-2.5 py-2 text-left transition-colors ${
            isActive ? "bg-[var(--paper)] text-[var(--ink)]" : "hover:bg-[var(--paper-hover)]"
          }`}
        >
          <span
            aria-hidden="true"
            className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${
              isActive
                ? "bg-[var(--accent)]"
                : "border border-[var(--line-strong)] group-hover:border-[var(--accent)]"
            }`}
          />
          <div className="min-w-0 flex-1">
            <p
              className={`truncate font-editorial text-[0.96rem] leading-snug ${
                isActive ? "text-[var(--accent)]" : "text-[var(--ink)]"
              }`}
            >
              {item.title}
            </p>
            <div className="mt-0.5 flex items-center justify-between gap-2">
              <span className="truncate text-[0.72rem] text-[var(--muted)]">
                {hideArtist
                  ? item.releaseYear
                    ? `Rilis ${item.releaseYear}`
                    : `${item.lineCount} baris`
                  : `${item.artist}${item.releaseYear ? ` · ${item.releaseYear}` : ""}`}
              </span>
              <span className="font-mono-meta shrink-0 text-[0.6rem] text-[var(--muted)]">
                {formatShortDate(item.updatedAt)}
              </span>
            </div>
          </div>
        </button>
      </li>
    );
  }

  const content = (
    <div className="flex h-full flex-col bg-[var(--paper-elevated)]">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-4">
        <div>
          <p className="font-mono-meta text-[0.68rem] tracking-[0.06em] text-[var(--muted)] uppercase">
            Arsip Riwayat
          </p>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            {effectiveTotal > items.length
              ? `${items.length} dari ${effectiveTotal} lagu`
              : `${effectiveTotal} lagu tersimpan`}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onCreateNew();
              onCloseMobile();
            }}
            aria-label="Buat terjemahan baru"
            className="pill-primary min-h-9 px-3.5 py-1.5 text-xs"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Baru</span>
          </button>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onCloseMobile}
            aria-label="Tutup panel riwayat"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--line)] text-[var(--ink)] lg:hidden"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Search + View Mode + Sort Controls */}
      <div className="space-y-2.5 border-b border-[var(--line)] p-3.5">
        <label htmlFor="history-search-input" className="sr-only">
          Cari judul, penyanyi, atau potongan lirik
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
            aria-hidden="true"
          />
          <input
            id="history-search-input"
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Cari judul, penyanyi, lirik..."
            className="min-h-10 w-full rounded border border-[var(--line-strong)] bg-[var(--paper)] py-2 pr-3 pl-9 text-sm text-[var(--ink)] placeholder:text-[var(--muted)]"
          />
        </div>

        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Tampilan daftar lagu"
            className="inline-flex shrink-0 rounded border border-[var(--line-strong)] bg-[var(--paper)] p-0.5"
          >
            <button
              type="button"
              onClick={() => onViewModeChange("grouped")}
              aria-pressed={viewMode === "grouped"}
              title="Kelompokkan per penyanyi"
              className={`inline-flex min-h-8 items-center gap-1 rounded-sm px-2 text-[0.7rem] font-semibold transition-colors ${
                viewMode === "grouped"
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              <Users className="h-3 w-3" aria-hidden="true" />
              <span>Penyanyi</span>
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange("list")}
              aria-pressed={viewMode === "list"}
              title="Daftar datar"
              className={`inline-flex min-h-8 items-center gap-1 rounded-sm px-2 text-[0.7rem] font-semibold transition-colors ${
                viewMode === "list"
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              <List className="h-3 w-3" aria-hidden="true" />
              <span>Daftar</span>
            </button>
          </div>

          <div className="relative min-w-0 flex-1">
            <label htmlFor="history-sort-select" className="sr-only">
              Urutkan riwayat lagu
            </label>
            <ArrowUpDown
              className="pointer-events-none absolute top-1/2 left-2.5 h-3 w-3 -translate-y-1/2 text-[var(--muted)]"
              aria-hidden="true"
            />
            <select
              id="history-sort-select"
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value as HistorySortOption)}
              className="min-h-9 w-full rounded border border-[var(--line-strong)] bg-[var(--paper)] py-1 pr-2 pl-7 text-xs font-medium text-[var(--ink)]"
            >
              {HISTORY_SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {viewMode === "grouped" && artistGroups.length > 1 && !isSearching ? (
          <div className="flex items-center justify-between pt-0.5 text-[0.68rem] text-[var(--muted)]">
            <span className="font-mono-meta">{artistGroups.length} penyanyi</span>
            <button
              type="button"
              onClick={handleToggleAllGroups}
              className="font-semibold text-[var(--accent)] hover:underline"
            >
              {allGroupsExpanded ? "Tutup semua" : "Buka semua"}
            </button>
          </div>
        ) : null}
      </div>

      {/* List / Artist Groups */}
      <nav aria-label="Daftar riwayat terjemahan" className="flex-1 overflow-y-auto px-3 py-2.5">
        {errorMessage ? (
          <div
            role="alert"
            className="rounded border border-[var(--danger)] bg-[var(--danger-soft)] p-3 text-xs text-[var(--danger)]"
          >
            <p>{errorMessage}</p>
            <button type="button" onClick={onRetryLoad} className="mt-2 font-semibold underline">
              Coba muat ulang
            </button>
          </div>
        ) : isLoading && items.length === 0 ? (
          <HistoryListSkeleton />
        ) : items.length === 0 ? (
          <div className="px-2 py-8">
            <p className="font-editorial text-base text-[var(--ink)]">
              {isSearching ? "Tidak ada lagu yang cocok" : "Arsip masih kosong"}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted)]">
              {isSearching
                ? "Coba kata kunci judul atau nama penyanyi lain."
                : "Tempel lirik lagu pertamamu dan setiap hasil terjemahan akan otomatis tercatat di sini."}
            </p>
          </div>
        ) : viewMode === "list" ? (
          <ul className="divide-y divide-[var(--line)]">
            {sortedFlatItems.map((item) => renderSongRow(item, false))}
          </ul>
        ) : (
          <div className="space-y-2">
            {artistGroups.map((group, groupIndex) => {
              const containsActive = group.items.some((item) => item.id === activeId);
              const expanded = isGroupExpanded(group.artistKey, groupIndex, containsActive);
              const capExpanded = isSearching || Boolean(expandedArtistCaps[group.artistKey]);
              const visibleSongs = capExpanded
                ? group.items
                : group.items.slice(0, DEFAULT_PER_ARTIST_VISIBLE_CAP);
              const hiddenInGroup = group.items.length - visibleSongs.length;

              return (
                <section
                  key={group.artistKey}
                  aria-label={`Penyanyi ${group.artistLabel}`}
                  className="rounded border border-[var(--line)]/80 bg-[var(--paper)]/45"
                >
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => toggleGroup(group.artistKey, expanded)}
                    className="flex min-h-9 w-full items-center justify-between gap-2 px-2.5 py-2 text-left transition-colors hover:bg-[var(--paper-hover)]"
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      {expanded ? (
                        <ChevronDown
                          className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]"
                          aria-hidden="true"
                        />
                      ) : (
                        <ChevronRight
                          className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]"
                          aria-hidden="true"
                        />
                      )}
                      <span
                        className={`truncate text-xs font-semibold ${
                          containsActive ? "text-[var(--accent)]" : "text-[var(--ink)]"
                        }`}
                      >
                        {group.artistLabel}
                      </span>
                    </span>
                    <span className="font-mono-meta shrink-0 rounded-full bg-[var(--paper-elevated)] px-2 py-0.5 text-[0.62rem] text-[var(--muted)]">
                      {group.items.length}
                    </span>
                  </button>

                  {expanded ? (
                    <div className="border-t border-[var(--line)]/70 px-1 py-1">
                      <ul className="divide-y divide-[var(--line)]/50">
                        {visibleSongs.map((item) => renderSongRow(item, true))}
                      </ul>
                      {hiddenInGroup > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedArtistCaps((prev) => ({
                              ...prev,
                              [group.artistKey]: true,
                            }))
                          }
                          className="mt-1 w-full rounded py-1.5 text-center text-[0.7rem] font-semibold text-[var(--accent)] transition-colors hover:bg-[var(--accent-soft)]"
                        >
                          +{hiddenInGroup} lagu lainnya dari {group.artistLabel}
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </section>
              );
            })}
          </div>
        )}

        {hasMore ? (
          <button
            type="button"
            disabled={isLoading}
            onClick={onLoadMore}
            className="mt-3 min-h-10 w-full rounded border border-[var(--line-strong)] bg-[var(--paper)] px-3 text-center text-xs font-semibold text-[var(--accent)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:opacity-55"
          >
            {isLoading ? "Memuat..." : `Muat ${nextBatchSize} lagu lagi`}
          </button>
        ) : null}
      </nav>

      {/* Footer: Display Limit Rules */}
      <div className="flex items-center justify-between gap-2 border-t border-[var(--line)] bg-[var(--paper-elevated)] px-3.5 py-2.5 text-[0.68rem] text-[var(--muted)]">
        <span className="font-mono-meta">Per halaman</span>
        <div role="group" aria-label="Jumlah lagu per halaman" className="flex items-center gap-1">
          {HISTORY_PAGE_SIZE_OPTIONS.map((size) => (
            <button
              key={size}
              type="button"
              aria-pressed={pageSize === size}
              onClick={() => onPageSizeChange(size)}
              className={`min-h-7 min-w-8 rounded px-2 font-mono-meta text-[0.68rem] font-semibold transition-colors ${
                pageSize === size
                  ? "bg-[var(--accent)] text-[#f4f0e7]"
                  : "border border-[var(--line)] bg-[var(--paper)] text-[var(--ink-secondary)] hover:border-[var(--accent)]"
              }`}
            >
              {size}
            </button>
          ))}
        </div>
      </div>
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
          aria-label="Riwayat terjemahan lagu"
          className="fixed inset-0 z-50 flex lg:hidden"
        >
          <div className="w-80 max-w-[85vw] border-r border-[var(--line)]">{content}</div>
          <button
            type="button"
            aria-label="Tutup riwayat"
            onClick={onCloseMobile}
            className="flex-1 bg-black/45"
          />
        </div>
      ) : null}
    </>
  );
}
