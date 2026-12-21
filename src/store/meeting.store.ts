"use client";

import { create } from "zustand";
import type {
  MeetingAudioSource,
  MeetingDirectionMode,
  MeetingSourceLang,
  MeetingTargetLang,
} from "@/src/domain/entities/meeting";
import type {
  MeetingSegmentDto,
  MeetingSessionDetailDto,
  MeetingSessionSummaryDto,
} from "@/src/infrastructure/http/meeting-dtos";
import type { VadPhase } from "@/src/lib/audio/vad-state-machine";

export type LiveCaptureStatus = "idle" | VadPhase;

interface MeetingState {
  sessions: MeetingSessionSummaryDto[];
  nextCursor: string | null;
  activeSession: MeetingSessionDetailDto | null;
  searchQuery: string;
  isLoadingList: boolean;
  isLoadingDetail: boolean;
  isSummarizing: boolean;
  errorMessage: string | null;
  listError: string | null;

  captureStatus: LiveCaptureStatus;
  audioLevel: number;
  pendingCount: number;
  audioSource: MeetingAudioSource;
  sourceLang: MeetingSourceLang;
  targetLang: MeetingTargetLang;
  directionMode: MeetingDirectionMode;
  showPinyin: boolean;
  speechThreshold: number;
  silenceHangoverMs: number;

  setInitialSessions: (items: MeetingSessionSummaryDto[], nextCursor: string | null) => void;
  setSessionsList: (items: MeetingSessionSummaryDto[], nextCursor: string | null) => void;
  appendSessionsList: (items: MeetingSessionSummaryDto[], nextCursor: string | null) => void;
  setActiveSession: (session: MeetingSessionDetailDto | null) => void;
  upsertSession: (session: MeetingSessionDetailDto) => void;
  appendSegmentToActive: (segment: MeetingSegmentDto) => void;
  removeSession: (sessionId: string) => void;

  setSearchQuery: (q: string) => void;
  setLoadingList: (loading: boolean) => void;
  setLoadingDetail: (loading: boolean) => void;
  setSummarizing: (loading: boolean) => void;
  setErrorMessage: (msg: string | null) => void;
  setListError: (msg: string | null) => void;

  setCaptureStatus: (status: LiveCaptureStatus) => void;
  setAudioLevel: (level: number) => void;
  incrementPending: () => void;
  decrementPending: () => void;
  setAudioSource: (source: MeetingAudioSource) => void;
  setSourceLang: (lang: MeetingSourceLang) => void;
  setTargetLang: (lang: MeetingTargetLang) => void;
  setDirectionMode: (mode: MeetingDirectionMode) => void;
  setShowPinyin: (show: boolean) => void;
  setSpeechThreshold: (threshold: number) => void;
  setSilenceHangoverMs: (ms: number) => void;
}

function toSummary(detail: MeetingSessionDetailDto): MeetingSessionSummaryDto {
  return {
    id: detail.id,
    title: detail.title,
    sourceLang: detail.sourceLang,
    targetLang: detail.targetLang,
    directionMode: detail.directionMode,
    segmentCount: detail.segmentCount,
    hasSummary: detail.hasSummary,
    createdAt: detail.createdAt,
    updatedAt: detail.updatedAt,
  };
}

export const useMeetingStore = create<MeetingState>((set) => ({
  sessions: [],
  nextCursor: null,
  activeSession: null,
  searchQuery: "",
  isLoadingList: false,
  isLoadingDetail: false,
  isSummarizing: false,
  errorMessage: null,
  listError: null,

  captureStatus: "idle",
  audioLevel: 0,
  pendingCount: 0,
  audioSource: "mic",
  sourceLang: "zh",
  targetLang: "id",
  directionMode: "two_way",
  showPinyin: true,
  speechThreshold: 0.016,
  silenceHangoverMs: 1050,

  setInitialSessions: (sessions, nextCursor) => set({ sessions, nextCursor }),
  setSessionsList: (sessions, nextCursor) => set({ sessions, nextCursor }),
  appendSessionsList: (items, nextCursor) =>
    set((state) => ({
      sessions: [
        ...state.sessions,
        ...items.filter((item) => !state.sessions.some((prev) => prev.id === item.id)),
      ],
      nextCursor,
    })),

  setActiveSession: (session) =>
    set((state) => ({
      activeSession: session,
      sourceLang: session ? session.sourceLang : state.sourceLang,
      targetLang: session ? session.targetLang : state.targetLang,
      directionMode: session ? session.directionMode : state.directionMode,
      errorMessage: null,
    })),

  upsertSession: (detail) =>
    set((state) => {
      const summary = toSummary(detail);
      const remaining = state.sessions.filter((item) => item.id !== summary.id);
      return {
        sessions: [summary, ...remaining],
        activeSession: detail,
        sourceLang: detail.sourceLang,
        targetLang: detail.targetLang,
        directionMode: detail.directionMode,
      };
    }),

  appendSegmentToActive: (segment) =>
    set((state) => {
      if (!state.activeSession || state.activeSession.id !== segment.sessionId) {
        return state;
      }

      const alreadyExists = state.activeSession.segments.some((s) => s.id === segment.id);
      const nextSegments = alreadyExists
        ? state.activeSession.segments
        : [...state.activeSession.segments, segment];

      const updatedDetail: MeetingSessionDetailDto = {
        ...state.activeSession,
        segmentCount: nextSegments.length,
        updatedAt: segment.createdAt,
        segments: nextSegments,
      };

      const summary = toSummary(updatedDetail);
      const remaining = state.sessions.filter((item) => item.id !== summary.id);

      return {
        activeSession: updatedDetail,
        sessions: [summary, ...remaining],
      };
    }),

  removeSession: (sessionId) =>
    set((state) => {
      const nextSessions = state.sessions.filter((item) => item.id !== sessionId);
      const deletingActive = state.activeSession?.id === sessionId;
      return {
        sessions: nextSessions,
        activeSession: deletingActive ? null : state.activeSession,
      };
    }),

  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setLoadingList: (isLoadingList) => set({ isLoadingList }),
  setLoadingDetail: (isLoadingDetail) => set({ isLoadingDetail }),
  setSummarizing: (isSummarizing) => set({ isSummarizing }),
  setErrorMessage: (errorMessage) => set({ errorMessage }),
  setListError: (listError) => set({ listError }),

  setCaptureStatus: (captureStatus) => set({ captureStatus }),
  setAudioLevel: (audioLevel) => set({ audioLevel }),
  incrementPending: () => set((state) => ({ pendingCount: state.pendingCount + 1 })),
  decrementPending: () =>
    set((state) => ({ pendingCount: Math.max(0, state.pendingCount - 1) })),
  setAudioSource: (audioSource) => set({ audioSource }),
  setSourceLang: (sourceLang) => set({ sourceLang }),
  setTargetLang: (targetLang) => set({ targetLang }),
  setDirectionMode: (directionMode) => set({ directionMode }),
  setShowPinyin: (showPinyin) => set({ showPinyin }),
  setSpeechThreshold: (speechThreshold) => set({ speechThreshold }),
  setSilenceHangoverMs: (silenceHangoverMs) => set({ silenceHangoverMs }),
}));
