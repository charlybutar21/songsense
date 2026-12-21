"use client";

import { History, LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { HistorySidebar } from "@/src/components/lyrics/history-sidebar";
import { LyricsInputForm } from "@/src/components/lyrics/lyrics-input-form";
import { LyricsReader } from "@/src/components/lyrics/lyrics-reader";
import { AppErrorBoundary } from "@/src/components/ui/error-boundary";
import { ReadingSkeleton } from "@/src/components/ui/reading-skeleton";
import { ThemeToggle } from "@/src/components/ui/theme-toggle";
import type {
  HistoryDetailDto,
  HistorySummaryDto,
} from "@/src/infrastructure/http/problem-details";
import { ApiClientError, apiClient } from "@/src/lib/api-client";
import { useReaderStore } from "@/src/store/reader.store";

interface WorkspaceShellProps {
  readonly user: {
    readonly id: string;
    readonly name: string;
    readonly email: string;
  };
  readonly initialHistory: readonly HistorySummaryDto[];
  readonly initialNextCursor: string | null;
}

export function WorkspaceShell({
  user,
  initialHistory,
  initialNextCursor,
}: WorkspaceShellProps) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const hydratedRef = useRef(false);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const {
    mode,
    historyItems,
    nextCursor,
    activeTranslation,
    searchQuery,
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
    setTranslating,
    setLoadingHistory,
    setLoadingDetail,
    setErrorMessage,
    setHistoryError,
    setMobileHistoryOpen,
  } = useReaderStore();

  useEffect(() => {
    if (!hydratedRef.current) {
      hydratedRef.current = true;
      setInitialHistory([...initialHistory], initialNextCursor);
    }
  }, [initialHistory, initialNextCursor, setInitialHistory]);

  const fetchHistory = useCallback(
    async (query: string, cursor?: string) => {
      setLoadingHistory(true);
      setHistoryError(null);
      try {
        const page = await apiClient.listHistory({
          query: query.trim() || undefined,
          cursor,
          limit: 20,
        });
        if (cursor) {
          appendHistoryList(page.items, page.nextCursor);
        } else {
          setHistoryList(page.items, page.nextCursor);
        }
      } catch (error) {
        if (error instanceof ApiClientError && error.status === 401) {
          router.push("/login");
          return;
        }
        setHistoryError(
          error instanceof Error ? error.message : "Gagal memuat daftar riwayat lagu.",
        );
      } finally {
        setLoadingHistory(false);
      }
    },
    [appendHistoryList, router, setHistoryError, setHistoryList, setLoadingHistory],
  );

  function handleSearchChange(nextQuery: string) {
    setSearchQuery(nextQuery);
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
    }
    searchDebounceRef.current = setTimeout(() => {
      void fetchHistory(nextQuery);
    }, 280);
  }

  async function handleSelectHistory(historyId: string) {
    setLoadingDetail(true);
    setErrorMessage(null);
    setMode("read");
    try {
      const detail = await apiClient.getHistoryDetail(historyId);
      setActiveTranslation(detail);
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) {
        router.push("/login");
        return;
      }
      setErrorMessage(
        error instanceof Error ? error.message : "Gagal membuka lirik dari riwayat.",
      );
      setMode("compose");
    } finally {
      setLoadingDetail(false);
    }
  }

  async function handleTranslateLyrics(rawLyrics: string) {
    setTranslating(true);
    setErrorMessage(null);
    try {
      const detail = await apiClient.translateLyrics({ rawLyrics });
      upsertHistoryItem(detail);
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) {
        router.push("/login");
        return;
      }
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Terjemahan gagal diproses. Silakan coba lagi.",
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
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Gagal menerjemahkan ulang lirik.",
      );
    } finally {
      setTranslating(false);
      setIsMutating(false);
    }
  }

  async function handleUpdateMetadata(historyId: string, title: string, artist: string) {
    setIsMutating(true);
    try {
      const updated = await apiClient.updateMetadata(historyId, { title, artist });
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
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Gagal menghapus riwayat lagu.",
      );
    } finally {
      setIsMutating(false);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await apiClient.signOut();
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <AppErrorBoundary>
      <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)]">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileHistoryOpen(true)}
              aria-label="Buka riwayat terjemahan"
              aria-expanded={mobileHistoryOpen}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--ink-primary)] lg:hidden"
            >
              <History className="h-5 w-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTranslation(null);
                setMode("compose");
              }}
              className="font-editorial text-2xl font-semibold tracking-tight text-[var(--ink-primary)]"
            >
              SongSense
            </button>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden max-w-44 truncate text-sm text-[var(--ink-secondary)] md:inline">
              {user.name}
            </span>
            <ThemeToggle />
            <button
              type="button"
              disabled={signingOut}
              onClick={() => void handleSignOut()}
              aria-label="Keluar dari akun"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-60"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{signingOut ? "Keluar..." : "Keluar"}</span>
            </button>
          </div>
        </header>

        <div className="flex flex-1">
          <HistorySidebar
            items={historyItems}
            activeId={mode === "read" ? (activeTranslation?.id ?? null) : null}
            searchQuery={searchQuery}
            isLoading={isLoadingHistory}
            errorMessage={historyError}
            hasMore={Boolean(nextCursor)}
            mobileOpen={mobileHistoryOpen}
            onSearchChange={handleSearchChange}
            onSelectItem={(id) => void handleSelectHistory(id)}
            onCreateNew={() => {
              setActiveTranslation(null);
              setMode("compose");
            }}
            onLoadMore={() => {
              if (nextCursor) {
                void fetchHistory(searchQuery, nextCursor);
              }
            }}
            onRetryLoad={() => void fetchHistory(searchQuery)}
            onCloseMobile={() => setMobileHistoryOpen(false)}
          />

          <main className="flex-1 px-4 py-8 sm:px-8 sm:py-10">
            {isTranslating ? (
              <ReadingSkeleton label="Mengenali judul lagu, menerjemahkan baris demi baris, dan merangkum maknanya..." />
            ) : isLoadingDetail ? (
              <ReadingSkeleton label="Membuka terjemahan dari riwayat tersimpan..." />
            ) : mode === "read" && activeTranslation ? (
              <>
                {errorMessage ? (
                  <div
                    role="alert"
                    className="mx-auto mb-4 max-w-2xl rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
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
        </div>
      </div>
    </AppErrorBoundary>
  );
}
