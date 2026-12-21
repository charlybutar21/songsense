"use client";

import { History, Mic, Music2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { HistorySidebar } from "@/src/components/lyrics/history-sidebar";
import { LyricsInputForm } from "@/src/components/lyrics/lyrics-input-form";
import { LyricsReader } from "@/src/components/lyrics/lyrics-reader";
import { LiveMeetingWorkspace } from "@/src/components/meeting/live-meeting-workspace";
import { MeetingHistorySidebar } from "@/src/components/meeting/meeting-history-sidebar";
import { BrandMark } from "@/src/components/ui/brand-mark";
import { AppErrorBoundary } from "@/src/components/ui/error-boundary";
import { ReadingSkeleton, TranslationProgressState } from "@/src/components/ui/reading-skeleton";
import { ThemeToggle } from "@/src/components/ui/theme-toggle";
import {
  parseHistoryPageSize,
  parseHistorySort,
  type HistoryPageSize,
  type HistorySortOption,
  type HistoryViewMode,
} from "@/src/domain/services/history-organizer.service";
import type { MeetingSessionSummaryDto } from "@/src/infrastructure/http/meeting-dtos";
import type {
  HistoryDetailDto,
  HistorySummaryDto,
} from "@/src/infrastructure/http/problem-details";
import { apiClient } from "@/src/lib/api-client";
import { useMeetingStore } from "@/src/store/meeting.store";
import { useReaderStore } from "@/src/store/reader.store";

export type AppFeatureTab = "translate" | "lyrics";

interface WorkspaceShellProps {
  readonly initialTab: AppFeatureTab;
  readonly initialHistory: readonly HistorySummaryDto[];
  readonly initialNextCursor: string | null;
  readonly initialHistoryTotalCount: number;
  readonly initialSelectedSong: HistoryDetailDto | null;
  readonly initialMeetings: readonly MeetingSessionSummaryDto[];
  readonly initialMeetingsNextCursor: string | null;
}

const HISTORY_PREFS_STORAGE_KEY = "voicesense-history-prefs";

export function WorkspaceShell({
  initialTab,
  initialHistory,
  initialNextCursor,
  initialHistoryTotalCount,
  initialSelectedSong,
  initialMeetings,
  initialMeetingsNextCursor,
}: WorkspaceShellProps) {
  const [activeTab, setActiveTab] = useState<AppFeatureTab>(initialTab);
  const [isMutating, setIsMutating] = useState(false);
  const hydratedRef = useRef(false);
  const lyricsSearchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const meetingSearchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const {
    mode,
    historyItems,
    nextCursor,
    totalCount: historyTotalCount,
    activeTranslation,
    searchQuery,
    historySort,
    historyViewMode,
    historyPageSize,
    isTranslating,
    isLoadingHistory,
    isLoadingDetail,
    errorMessage,
    historyError,
    mobileHistoryOpen,
    setInitialHistory,
    setHistoryList,
    appendHistoryList,
    setActiveTranslation,
    upsertHistoryItem,
    removeHistoryItem,
    setMode,
    setSearchQuery,
    setHistorySort,
    setHistoryViewMode,
    setHistoryPageSize,
    setTranslating,
    setLoadingHistory,
    setLoadingDetail,
    setErrorMessage,
    setHistoryError,
    setMobileHistoryOpen,
  } = useReaderStore();

  const {
    sessions: meetingSessions,
    nextCursor: meetingNextCursor,
    activeSession,
    searchQuery: meetingSearchQuery,
    isLoadingList: isLoadingMeetings,
    isLoadingDetail: isLoadingMeetingDetail,
    listError: meetingListError,
    captureStatus,
    setInitialSessions,
    setSessionsList,
    appendSessionsList,
    setActiveSession,
    removeSession,
    setSearchQuery: setMeetingSearchQuery,
    setLoadingList: setLoadingMeetings,
    setLoadingDetail: setLoadingMeetingDetail,
    setErrorMessage: setMeetingErrorMessage,
    setListError: setMeetingListError,
  } = useMeetingStore();

  const updateBrowserUrl = useCallback((tab: AppFeatureTab, songId?: string | null) => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (tab === "lyrics") {
      url.searchParams.set("tab", "lyrics");
      if (songId) {
        url.searchParams.set("song", songId);
      } else {
        url.searchParams.delete("song");
      }
    } else {
      url.searchParams.delete("tab");
      url.searchParams.delete("song");
    }
    window.history.replaceState(null, "", url.pathname + url.search);
  }, []);

  const fetchLyricsHistory = useCallback(
    async (
      query: string,
      options?: {
        readonly cursor?: string;
        readonly sort?: HistorySortOption;
        readonly limit?: HistoryPageSize;
      },
    ) => {
      setLoadingHistory(true);
      setHistoryError(null);
      const effectiveSort = options?.sort ?? useReaderStore.getState().historySort;
      const effectiveLimit = options?.limit ?? useReaderStore.getState().historyPageSize;
      try {
        const page = await apiClient.listHistory({
          query: query.trim() || undefined,
          cursor: options?.cursor,
          sort: effectiveSort,
          limit: effectiveLimit,
        });
        if (options?.cursor) {
          appendHistoryList(page.items, page.nextCursor, page.totalCount);
        } else {
          setHistoryList(page.items, page.nextCursor, page.totalCount);
        }
      } catch (error) {
        setHistoryError(
          error instanceof Error ? error.message : "Failed to load lyrics library.",
        );
      } finally {
        setLoadingHistory(false);
      }
    },
    [appendHistoryList, setHistoryError, setHistoryList, setLoadingHistory],
  );

  useEffect(() => {
    if (!hydratedRef.current) {
      hydratedRef.current = true;
      setInitialHistory([...initialHistory], initialNextCursor, initialHistoryTotalCount);
      setInitialSessions([...initialMeetings], initialMeetingsNextCursor);
      if (initialSelectedSong) {
        setActiveTranslation(initialSelectedSong);
      }

      try {
        const rawPrefs = localStorage.getItem(HISTORY_PREFS_STORAGE_KEY);
        if (rawPrefs) {
          const parsed = JSON.parse(rawPrefs) as {
            sort?: string;
            viewMode?: string;
            pageSize?: number;
          };
          const savedSort = parseHistorySort(parsed.sort);
          const savedView: HistoryViewMode = parsed.viewMode === "list" ? "list" : "grouped";
          const savedLimit = parseHistoryPageSize(parsed.pageSize);
          setHistorySort(savedSort);
          setHistoryViewMode(savedView);
          setHistoryPageSize(savedLimit);

          if (savedSort !== "recent" || savedLimit !== 20) {
            void fetchLyricsHistory("", { sort: savedSort, limit: savedLimit });
          }
        }
      } catch {
        // Ignore storage read errors
      }
    }
  }, [
    fetchLyricsHistory,
    initialHistory,
    initialHistoryTotalCount,
    initialMeetings,
    initialMeetingsNextCursor,
    initialNextCursor,
    initialSelectedSong,
    setActiveTranslation,
    setHistoryPageSize,
    setHistorySort,
    setHistoryViewMode,
    setInitialHistory,
    setInitialSessions,
  ]);

  function persistHistoryPrefs(next: {
    sort?: HistorySortOption;
    viewMode?: HistoryViewMode;
    pageSize?: HistoryPageSize;
  }) {
    try {
      const state = useReaderStore.getState();
      localStorage.setItem(
        HISTORY_PREFS_STORAGE_KEY,
        JSON.stringify({
          sort: next.sort ?? state.historySort,
          viewMode: next.viewMode ?? state.historyViewMode,
          pageSize: next.pageSize ?? state.historyPageSize,
        }),
      );
    } catch {
      // Ignore storage write errors
    }
  }

  function handleHistorySortChange(nextSort: HistorySortOption) {
    setHistorySort(nextSort);
    persistHistoryPrefs({ sort: nextSort });
    void fetchLyricsHistory(searchQuery, { sort: nextSort, limit: historyPageSize });
  }

  function handleHistoryViewModeChange(nextView: HistoryViewMode) {
    setHistoryViewMode(nextView);
    persistHistoryPrefs({ viewMode: nextView });
  }

  function handleHistoryPageSizeChange(nextSize: HistoryPageSize) {
    setHistoryPageSize(nextSize);
    persistHistoryPrefs({ pageSize: nextSize });
    void fetchLyricsHistory(searchQuery, { sort: historySort, limit: nextSize });
  }

  const fetchMeetingSessions = useCallback(
    async (query: string, cursor?: string) => {
      setLoadingMeetings(true);
      setMeetingListError(null);
      try {
        const page = await apiClient.listMeetings({
          query: query.trim() || undefined,
          cursor,
          limit: 20,
        });
        if (cursor) {
          appendSessionsList(page.items, page.nextCursor);
        } else {
          setSessionsList(page.items, page.nextCursor);
        }
      } catch (error) {
        setMeetingListError(
          error instanceof Error ? error.message : "Failed to load Live Translate archive.",
        );
      } finally {
        setLoadingMeetings(false);
      }
    },
    [appendSessionsList, setLoadingMeetings, setMeetingListError, setSessionsList],
  );

  function handleSwitchTab(nextTab: AppFeatureTab) {
    setActiveTab(nextTab);
    updateBrowserUrl(nextTab, nextTab === "lyrics" ? activeTranslation?.id : null);
  }

  function handleLyricsSearchChange(nextQuery: string) {
    setSearchQuery(nextQuery);
    if (lyricsSearchDebounceRef.current) {
      clearTimeout(lyricsSearchDebounceRef.current);
    }
    lyricsSearchDebounceRef.current = setTimeout(() => {
      void fetchLyricsHistory(nextQuery);
    }, 280);
  }

  function handleMeetingSearchChange(nextQuery: string) {
    setMeetingSearchQuery(nextQuery);
    if (meetingSearchDebounceRef.current) {
      clearTimeout(meetingSearchDebounceRef.current);
    }
    meetingSearchDebounceRef.current = setTimeout(() => {
      void fetchMeetingSessions(nextQuery);
    }, 280);
  }

  async function handleSelectHistory(historyId: string) {
    setLoadingDetail(true);
    setErrorMessage(null);
    setMode("read");
    try {
      const detail = await apiClient.getHistoryDetail(historyId);
      setActiveTranslation(detail);
      updateBrowserUrl("lyrics", detail.id);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to open song from library.",
      );
      setMode("compose");
      updateBrowserUrl("lyrics", null);
    } finally {
      setLoadingDetail(false);
    }
  }

  async function handleSelectMeeting(sessionId: string) {
    setLoadingMeetingDetail(true);
    setMeetingErrorMessage(null);
    try {
      const detail = await apiClient.getMeetingDetail(sessionId);
      setActiveSession(detail);
    } catch (error) {
      setMeetingErrorMessage(
        error instanceof Error ? error.message : "Failed to open Live Translate session.",
      );
    } finally {
      setLoadingMeetingDetail(false);
    }
  }

  async function handleDeleteMeeting(sessionId: string) {
    try {
      await apiClient.deleteMeeting(sessionId);
      removeSession(sessionId);
    } catch (error) {
      setMeetingErrorMessage(
        error instanceof Error ? error.message : "Failed to delete session.",
      );
    }
  }

  async function handleTranslateLyrics(rawLyrics: string) {
    setTranslating(true);
    setErrorMessage(null);
    try {
      const detail = await apiClient.translateLyrics({ rawLyrics });
      upsertHistoryItem(detail);
      updateBrowserUrl("lyrics", detail.id);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Translation failed. Please try again.",
      );
    } finally {
      setTranslating(false);
    }
  }

  async function handleRetranslate(item: HistoryDetailDto) {
    const reconstructedRaw = item.translatedLines
      .map((line) => (line.kind === "empty" ? "" : line.original))
      .join("\n");

    setIsMutating(true);
    setTranslating(true);
    setErrorMessage(null);
    try {
      const fresh = await apiClient.translateLyrics({
        rawLyrics: reconstructedRaw,
        forceRetranslate: true,
      });
      upsertHistoryItem(fresh);
      updateBrowserUrl("lyrics", fresh.id);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to retranslate lyrics.",
      );
    } finally {
      setTranslating(false);
      setIsMutating(false);
    }
  }

  async function handleUpdateMetadata(
    historyId: string,
    title: string,
    artist: string,
    releaseYear: number | null,
  ) {
    setIsMutating(true);
    try {
      const updated = await apiClient.updateMetadata(historyId, { title, artist, releaseYear });
      upsertHistoryItem(updated);
    } finally {
      setIsMutating(false);
    }
  }

  async function handleDeleteHistory(historyId: string) {
    setIsMutating(true);
    try {
      await apiClient.deleteHistory(historyId);
      removeHistoryItem(historyId);
      updateBrowserUrl("lyrics", null);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to delete song from library.",
      );
    } finally {
      setIsMutating(false);
    }
  }

  return (
    <AppErrorBoundary>
      <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
        <header className="sticky top-0 z-30 flex h-[4.5rem] items-center justify-between border-b border-[var(--line)] bg-[var(--paper)] px-4 sm:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileHistoryOpen(true)}
              aria-label={activeTab === "translate" ? "Open Live Archive" : "Open Lyrics Library"}
              aria-expanded={mobileHistoryOpen}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--line)] text-[var(--ink)] lg:hidden"
            >
              <History className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (activeTab === "translate") {
                  setActiveSession(null);
                } else {
                  setActiveTranslation(null);
                  setMode("compose");
                  updateBrowserUrl("lyrics", null);
                }
              }}
              aria-label="VoiceSense — Start new"
              className="inline-flex items-center gap-2.5 text-[var(--ink)]"
            >
              <BrandMark size={34} />
              <span className="font-editorial text-xl tracking-[-0.03em] text-[var(--ink)]">
                Voice<em className="text-[var(--accent)] italic">Sense</em>
              </span>
            </button>
          </div>

          <nav aria-label="Primary navigation" className="flex items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => handleSwitchTab("translate")}
              aria-current={activeTab === "translate" ? "page" : undefined}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors sm:px-4 sm:text-sm ${
                activeTab === "translate"
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--accent)]"
              }`}
            >
              <Mic className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Live Translate</span>
              {captureStatus !== "idle" ? (
                <span
                  aria-label="Listening active"
                  className="h-2 w-2 rounded-full bg-[var(--accent)]"
                />
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => handleSwitchTab("lyrics")}
              aria-current={activeTab === "lyrics" ? "page" : undefined}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors sm:px-4 sm:text-sm ${
                activeTab === "lyrics"
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--accent)]"
              }`}
            >
              <Music2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Song Lyrics</span>
            </button>
          </nav>

          <div className="flex items-center gap-2.5">
            <ThemeToggle />
          </div>
        </header>

        <div className="flex flex-1">
          {activeTab === "translate" ? (
            <>
              <MeetingHistorySidebar
                items={meetingSessions}
                activeId={activeSession?.id ?? null}
                searchQuery={meetingSearchQuery}
                isLoading={isLoadingMeetings}
                errorMessage={meetingListError}
                hasMore={Boolean(meetingNextCursor)}
                mobileOpen={mobileHistoryOpen}
                onSearchChange={handleMeetingSearchChange}
                onSelectSession={(id) => void handleSelectMeeting(id)}
                onCreateNew={() => setActiveSession(null)}
                onLoadMore={() => {
                  if (meetingNextCursor) {
                    void fetchMeetingSessions(meetingSearchQuery, meetingNextCursor);
                  }
                }}
                onRetryLoad={() => void fetchMeetingSessions(meetingSearchQuery)}
                onCloseMobile={() => setMobileHistoryOpen(false)}
              />

              <main className="flex-1 px-5 py-7 sm:px-10 sm:py-10">
                {isLoadingMeetingDetail ? (
                  <ReadingSkeleton label="Loading Live Translate session..." />
                ) : (
                  <LiveMeetingWorkspace onDeleteActive={handleDeleteMeeting} />
                )}
              </main>
            </>
          ) : (
            <>
              <HistorySidebar
                items={historyItems}
                totalCount={historyTotalCount}
                activeId={mode === "read" ? (activeTranslation?.id ?? null) : null}
                searchQuery={searchQuery}
                sortBy={historySort}
                viewMode={historyViewMode}
                pageSize={historyPageSize}
                isLoading={isLoadingHistory}
                errorMessage={historyError}
                hasMore={Boolean(nextCursor)}
                mobileOpen={mobileHistoryOpen}
                onSearchChange={handleLyricsSearchChange}
                onSortChange={handleHistorySortChange}
                onViewModeChange={handleHistoryViewModeChange}
                onPageSizeChange={handleHistoryPageSizeChange}
                onSelectItem={(id) => void handleSelectHistory(id)}
                onCreateNew={() => {
                  setActiveTranslation(null);
                  setMode("compose");
                  updateBrowserUrl("lyrics", null);
                }}
                onLoadMore={() => {
                  if (nextCursor) {
                    void fetchLyricsHistory(searchQuery, {
                      cursor: nextCursor,
                      sort: historySort,
                      limit: historyPageSize,
                    });
                  }
                }}
                onRetryLoad={() =>
                  void fetchLyricsHistory(searchQuery, {
                    sort: historySort,
                    limit: historyPageSize,
                  })
                }
                onCloseMobile={() => setMobileHistoryOpen(false)}
              />

              <main className="flex-1 px-5 py-8 sm:px-10 sm:py-12">
                {isTranslating ? (
                  <TranslationProgressState />
                ) : isLoadingDetail ? (
                  <ReadingSkeleton label="Loading song from library..." />
                ) : mode === "read" && activeTranslation ? (
                  <>
                    {errorMessage ? (
                      <div
                        role="alert"
                        className="mx-auto mb-5 max-w-3xl rounded border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
                      >
                        {errorMessage}
                      </div>
                    ) : null}
                    <LyricsReader
                      item={activeTranslation}
                      isMutating={isMutating}
                      onUpdateMetadata={handleUpdateMetadata}
                      onRetranslate={handleRetranslate}
                      onDelete={handleDeleteHistory}
                      onNewTranslation={() => {
                        setActiveTranslation(null);
                        setMode("compose");
                        updateBrowserUrl("lyrics", null);
                      }}
                    />
                  </>
                ) : (
                  <LyricsInputForm
                    isSubmitting={isTranslating}
                    errorMessage={errorMessage}
                    onSubmitLyrics={handleTranslateLyrics}
                  />
                )}
              </main>
            </>
          )}
        </div>
      </div>
    </AppErrorBoundary>
  );
}
