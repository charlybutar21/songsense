"use client";

import { create } from "zustand";
import type {
  HistoryDetailDto,
  HistorySummaryDto,
} from "@/src/infrastructure/http/problem-details";

export type WorkspaceMode = "compose" | "read";

interface ReaderState {
  mode: WorkspaceMode;
  historyItems: HistorySummaryDto[];
  nextCursor: string | null;
  activeTranslation: HistoryDetailDto | null;
  searchQuery: string;
  isTranslating: boolean;
  isLoadingHistory: boolean;
  isLoadingDetail: boolean;
  errorMessage: string | null;
  historyError: string | null;
  mobileHistoryOpen: boolean;

  setInitialHistory: (items: HistorySummaryDto[], nextCursor: string | null) => void;
  setHistoryList: (items: HistorySummaryDto[], nextCursor: string | null) => void;
  appendHistoryList: (items: HistorySummaryDto[], nextCursor: string | null) => void;
  setActiveTranslation: (item: HistoryDetailDto | null) => void;
  upsertHistoryItem: (item: HistoryDetailDto) => void;
  removeHistoryItem: (historyId: string) => void;
  setMode: (mode: WorkspaceMode) => void;
  setSearchQuery: (q: string) => void;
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
  activeTranslation: null,
  searchQuery: "",
  isTranslating: false,
  isLoadingHistory: false,
  isLoadingDetail: false,
  errorMessage: null,
  historyError: null,
  mobileHistoryOpen: false,

  setInitialHistory: (items, nextCursor) => set({ historyItems: items, nextCursor }),
  setHistoryList: (items, nextCursor) => set({ historyItems: items, nextCursor }),
  appendHistoryList: (items, nextCursor) =>
    set((state) => ({
      historyItems: [
        ...state.historyItems,
        ...items.filter((item) => !state.historyItems.some((prev) => prev.id === item.id)),
      ],
      nextCursor,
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
      const remaining = state.historyItems.filter((item) => item.id !== summary.id);
      return {
        historyItems: [summary, ...remaining],
        activeTranslation: detail,
        mode: "read",
      };
    }),
  removeHistoryItem: (historyId) =>
    set((state) => {
      const nextItems = state.historyItems.filter((item) => item.id !== historyId);
      const deletingActive = state.activeTranslation?.id === historyId;
      return {
        historyItems: nextItems,
        activeTranslation: deletingActive ? null : state.activeTranslation,
        mode: deletingActive ? "compose" : state.mode,
      };
    }),
  setMode: (mode) => set({ mode, errorMessage: null }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setTranslating: (isTranslating) => set({ isTranslating }),
  setLoadingHistory: (isLoadingHistory) => set({ isLoadingHistory }),
  setLoadingDetail: (isLoadingDetail) => set({ isLoadingDetail }),
  setErrorMessage: (errorMessage) => set({ errorMessage }),
  setHistoryError: (historyError) => set({ historyError }),
  setMobileHistoryOpen: (mobileHistoryOpen) => set({ mobileHistoryOpen }),
}));
