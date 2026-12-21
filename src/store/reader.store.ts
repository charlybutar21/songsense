"use client";

import { create } from "zustand";
import {
  DEFAULT_HISTORY_PAGE_SIZE,
  type HistoryPageSize,
  type HistorySortOption,
  type HistoryViewMode,
} from "@/src/domain/services/history-organizer.service";
import type {
  HistoryDetailDto,
  HistorySummaryDto,
} from "@/src/infrastructure/http/problem-details";

export type WorkspaceMode = "compose" | "read";

interface ReaderState {
  mode: WorkspaceMode;
  historyItems: HistorySummaryDto[];
  nextCursor: string | null;
  totalCount: number;
  activeTranslation: HistoryDetailDto | null;
  searchQuery: string;
  historySort: HistorySortOption;
  historyViewMode: HistoryViewMode;
  historyPageSize: HistoryPageSize;
  isTranslating: boolean;
  isLoadingHistory: boolean;
  isLoadingDetail: boolean;
  errorMessage: string | null;
  historyError: string | null;
  mobileHistoryOpen: boolean;

  setInitialHistory: (
    items: HistorySummaryDto[],
    nextCursor: string | null,
    totalCount: number,
  ) => void;
  setHistoryList: (
    items: HistorySummaryDto[],
    nextCursor: string | null,
    totalCount: number,
  ) => void;
  appendHistoryList: (
    items: HistorySummaryDto[],
    nextCursor: string | null,
    totalCount: number,
  ) => void;
  setActiveTranslation: (item: HistoryDetailDto | null) => void;
  upsertHistoryItem: (item: HistoryDetailDto) => void;
  removeHistoryItem: (historyId: string) => void;
  setMode: (mode: WorkspaceMode) => void;
  setSearchQuery: (q: string) => void;
  setHistorySort: (sort: HistorySortOption) => void;
  setHistoryViewMode: (view: HistoryViewMode) => void;
  setHistoryPageSize: (size: HistoryPageSize) => void;
  setTranslating: (loading: boolean) => void;
  setLoadingHistory: (loading: boolean) => void;
  setLoadingDetail: (loading: boolean) => void;
  setErrorMessage: (msg: string | null) => void;
  setHistoryError: (msg: string | null) => void;
  setMobileHistoryOpen: (open: boolean) => void;
}

function toSummary(detail: HistoryDetailDto): HistorySummaryDto {
  return {
    id: detail.id,
    translationId: detail.translationId,
    title: detail.title,
    artist: detail.artist,
    releaseYear: detail.releaseYear,
    confidence: detail.confidence,
    isCustomized: detail.isCustomized,
    emotionalTone: detail.emotionalTone,
    lineCount: detail.lineCount,
    createdAt: detail.createdAt,
    updatedAt: detail.updatedAt,
  };
}

export const useReaderStore = create<ReaderState>((set) => ({
  mode: "compose",
  historyItems: [],
  nextCursor: null,
  totalCount: 0,
  activeTranslation: null,
  searchQuery: "",
  historySort: "recent",
  historyViewMode: "grouped",
  historyPageSize: DEFAULT_HISTORY_PAGE_SIZE,
  isTranslating: false,
  isLoadingHistory: false,
  isLoadingDetail: false,
  errorMessage: null,
  historyError: null,
  mobileHistoryOpen: false,

  setInitialHistory: (items, nextCursor, totalCount) =>
    set({ historyItems: items, nextCursor, totalCount }),
  setHistoryList: (items, nextCursor, totalCount) =>
    set({ historyItems: items, nextCursor, totalCount }),
  appendHistoryList: (items, nextCursor, totalCount) =>
    set((state) => ({
      historyItems: [
        ...state.historyItems,
        ...items.filter((item) => !state.historyItems.some((prev) => prev.id === item.id)),
      ],
      nextCursor,
      totalCount,
    })),
  setActiveTranslation: (item) =>
    set({
      activeTranslation: item,
      mode: item ? "read" : "compose",
      errorMessage: null,
    }),
  upsertHistoryItem: (detail) =>
    set((state) => {
      const summary = toSummary(detail);
      const existed = state.historyItems.some((item) => item.id === summary.id);
      const remaining = state.historyItems.filter((item) => item.id !== summary.id);
      return {
        historyItems: [summary, ...remaining],
        totalCount: existed ? state.totalCount : state.totalCount + 1,
        activeTranslation: detail,
        mode: "read",
      };
    }),
  removeHistoryItem: (historyId) =>
    set((state) => {
      const existed = state.historyItems.some((item) => item.id === historyId);
      const nextItems = state.historyItems.filter((item) => item.id !== historyId);
      const deletingActive = state.activeTranslation?.id === historyId;
      return {
        historyItems: nextItems,
        totalCount: existed ? Math.max(0, state.totalCount - 1) : state.totalCount,
        activeTranslation: deletingActive ? null : state.activeTranslation,
        mode: deletingActive ? "compose" : state.mode,
      };
    }),
  setMode: (mode) => set({ mode, errorMessage: null }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setHistorySort: (historySort) => set({ historySort }),
  setHistoryViewMode: (historyViewMode) => set({ historyViewMode }),
  setHistoryPageSize: (historyPageSize) => set({ historyPageSize }),
  setTranslating: (isTranslating) => set({ isTranslating }),
  setLoadingHistory: (isLoadingHistory) => set({ isLoadingHistory }),
  setLoadingDetail: (isLoadingDetail) => set({ isLoadingDetail }),
  setErrorMessage: (errorMessage) => set({ errorMessage }),
  setHistoryError: (historyError) => set({ historyError }),
  setMobileHistoryOpen: (mobileHistoryOpen) => set({ mobileHistoryOpen }),
}));
