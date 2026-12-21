"use client";

import {
  ArrowLeftRight,
  Check,
  Copy,
  Edit3,
  Mic,
  MonitorSpeaker,
  Pause,
  Radio,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { MeetingSummaryPanel } from "@/src/components/meeting/meeting-summary-panel";
import { TranscriptFeed } from "@/src/components/meeting/transcript-feed";
import {
  getLanguageDisplayName,
  LIVE_TRANSLATE_PAIRS,
  type MeetingAudioSource,
  type MeetingDirectionMode,
  type MeetingSourceLang,
  type MeetingTargetLang,
} from "@/src/domain/entities/meeting";
import { ApiClientError, apiClient } from "@/src/lib/api-client";
import {
  isTabAudioSupported,
  LiveAudioController,
  type CapturedUtterancePayload,
} from "@/src/lib/audio/live-audio-controller";
import {
  isWebSpeechSupported,
  LiveSpeechRecognitionController,
  type CapturedTranscriptPayload,
} from "@/src/lib/audio/live-speech-recognition";
import { useMeetingStore } from "@/src/store/meeting.store";

interface LiveMeetingWorkspaceProps {
  readonly onDeleteActive: (sessionId: string) => Promise<void>;
}

const SOURCE_OPTIONS: readonly {
  readonly value: MeetingAudioSource;
  readonly label: string;
  readonly hint: string;
}[] = [
  { value: "mic", label: "Mikrofon", hint: "Tatap muka / speaker ruangan" },
  { value: "tab", label: "Audio Tab", hint: "Zoom / Meet / Teams (Desktop)" },
  { value: "mixed", label: "Mic + Tab", hint: "Suaramu + lawan bicara online" },
];

export function LiveMeetingWorkspace({ onDeleteActive }: LiveMeetingWorkspaceProps) {
  const router = useRouter();
  const [tabSupported, setTabSupported] = useState(true);
  const [webSpeechSupported, setWebSpeechSupported] = useState(false);
  const [activeEngine, setActiveEngine] = useState<"fast_text" | "audio_ai" | null>(null);
  const [interimText, setInterimText] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [copiedAll, setCopiedAll] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const {
    activeSession,
    isSummarizing,
    errorMessage,
    captureStatus,
    audioLevel,
    pendingCount,
    audioSource,
    sourceLang,
    targetLang,
    directionMode,
    showPinyin,
    speechThreshold,
    silenceHangoverMs,
    upsertSession,
    appendSegmentToActive,
    setSummarizing,
    setErrorMessage,
    setCaptureStatus,
    setAudioLevel,
    incrementPending,
    decrementPending,
    setAudioSource,
    setSourceLang,
    setTargetLang,
    setDirectionMode,
    setShowPinyin,
    setSpeechThreshold,
    setSilenceHangoverMs,
  } = useMeetingStore();

  const controllerRef = useRef<LiveAudioController | null>(null);
  const speechControllerRef = useRef<LiveSpeechRecognitionController | null>(null);
  const uploadQueueRef = useRef<Promise<void>>(Promise.resolve());
  const queueGenRef = useRef(0);
  const queuedPendingRef = useRef(0);
  const activeSessionIdRef = useRef<string | null>(activeSession?.id ?? null);
  const sourceLangRef = useRef<MeetingSourceLang>(sourceLang);
  const targetLangRef = useRef<MeetingTargetLang>(targetLang);
  const directionModeRef = useRef<MeetingDirectionMode>(directionMode);
  const audioSourceRef = useRef<MeetingAudioSource>(audioSource);

  useEffect(() => {
    setTabSupported(isTabAudioSupported());
    setWebSpeechSupported(isWebSpeechSupported());
  }, []);

  useEffect(() => {
    activeSessionIdRef.current = activeSession?.id ?? null;
    setConfirmDelete(false);
    setIsEditingTitle(false);
  }, [activeSession?.id]);

  useEffect(() => {
    sourceLangRef.current = sourceLang;
    targetLangRef.current = targetLang;
    directionModeRef.current = directionMode;
    audioSourceRef.current = audioSource;
    if (speechControllerRef.current?.isRunning()) {
      speechControllerRef.current.updateLanguage(sourceLang);
    }
  }, [sourceLang, targetLang, directionMode, audioSource]);

  useEffect(() => {
    controllerRef.current?.updateVadConfig({
      speechThreshold,
      silenceHangoverMs,
    });
  }, [speechThreshold, silenceHangoverMs]);

  useEffect(() => {
    return () => {
      queueGenRef.current += 1;
      speechControllerRef.current?.stop(false);
      void controllerRef.current?.stop(false);
    };
  }, []);

  const stopAllCapture = useCallback(async (flushPending: boolean) => {
    if (!flushPending) {
      queueGenRef.current += 1;
    }
    speechControllerRef.current?.stop(flushPending);
    await controllerRef.current?.stop(flushPending);
    setInterimText("");
    setActiveEngine(null);
    setCaptureStatus("idle");
    setAudioLevel(0);
  }, [setAudioLevel, setCaptureStatus]);

  const enqueueAudioUtterance = useCallback(
    (payload: CapturedUtterancePayload) => {
      const sessionId = activeSessionIdRef.current;
      if (!sessionId) return;

      // Prevent unbounded backlog if upstream AI is temporarily slow.
      if (queuedPendingRef.current >= 3) {
        return;
      }

      const gen = queueGenRef.current;
      queuedPendingRef.current += 1;
      incrementPending();
      uploadQueueRef.current = uploadQueueRef.current
        .then(async () => {
          if (gen !== queueGenRef.current) {
            return;
          }
          try {
            const response = await apiClient.interpretMeetingAudio(sessionId, {
              audioBase64: payload.audioBase64,
              mimeType: payload.mimeType,
              audioSource: payload.audioSource,
              durationMs: payload.durationMs,
              sourceLang: sourceLangRef.current,
              targetLang: targetLangRef.current,
              directionMode: directionModeRef.current,
            });

            if (gen === queueGenRef.current && !response.skipped && response.data) {
              appendSegmentToActive(response.data);
              setErrorMessage(null);
            }
          } catch (error) {
            if (error instanceof ApiClientError && error.status === 401) {
              await stopAllCapture(false);
              router.push("/login");
              return;
            }
            if (gen === queueGenRef.current) {
              setErrorMessage(
                error instanceof Error
                  ? error.message
                  : "Gagal menerjemahkan segmen suara. Sistem tetap mendengarkan.",
              );
            }
          } finally {
            queuedPendingRef.current = Math.max(0, queuedPendingRef.current - 1);
            decrementPending();
          }
        })
        .catch(() => {
          queuedPendingRef.current = Math.max(0, queuedPendingRef.current - 1);
          decrementPending();
        });
    },
    [
      appendSegmentToActive,
      decrementPending,
      incrementPending,
      router,
      setErrorMessage,
      stopAllCapture,
    ],
  );

  const enqueueTranscriptUtterance = useCallback(
    (payload: CapturedTranscriptPayload) => {
      const sessionId = activeSessionIdRef.current;
      if (!sessionId || !payload.transcriptText.trim()) return;

      const gen = queueGenRef.current;
      queuedPendingRef.current += 1;
      incrementPending();
      uploadQueueRef.current = uploadQueueRef.current
        .then(async () => {
          if (gen !== queueGenRef.current) {
            return;
          }
          try {
            const response = await apiClient.interpretMeetingAudio(sessionId, {
              transcriptText: payload.transcriptText,
              detectedLang: payload.detectedLang,
              audioSource: "mic",
              durationMs: payload.durationMs,
              sourceLang: sourceLangRef.current,
              targetLang: targetLangRef.current,
              directionMode: directionModeRef.current,
            });

            if (gen === queueGenRef.current && !response.skipped && response.data) {
              appendSegmentToActive(response.data);
              setErrorMessage(null);
            }
          } catch (error) {
            if (error instanceof ApiClientError && error.status === 401) {
              await stopAllCapture(false);
              router.push("/login");
              return;
            }
            if (gen === queueGenRef.current) {
              setErrorMessage(
                error instanceof Error
                  ? error.message
                  : "Gagal menerjemahkan ucapan. Sistem tetap mendengarkan.",
              );
            }
          } finally {
            queuedPendingRef.current = Math.max(0, queuedPendingRef.current - 1);
            decrementPending();
          }
        })
        .catch(() => {
          queuedPendingRef.current = Math.max(0, queuedPendingRef.current - 1);
          decrementPending();
        });
    },
    [
      appendSegmentToActive,
      decrementPending,
      incrementPending,
      router,
      setErrorMessage,
      stopAllCapture,
    ],
  );

  const startAudioAiEngine = useCallback(
    async (source: MeetingAudioSource) => {
      if (!controllerRef.current) {
        controllerRef.current = new LiveAudioController(
          {
            onPhaseChange: (phase) => setCaptureStatus(phase),
            onLevelChange: (level) => setAudioLevel(level),
            onUtteranceReady: (payload) => enqueueAudioUtterance(payload),
            onStreamEnded: (reason) => {
              setActiveEngine(null);
              if (reason) setStatusNotice(reason);
            },
          },
          {
            speechThreshold,
            silenceHangoverMs,
          },
        );
      }
      setActiveEngine("audio_ai");
      await controllerRef.current.start(source);
    },
    [
      enqueueAudioUtterance,
      setAudioLevel,
      setCaptureStatus,
      silenceHangoverMs,
      speechThreshold,
    ],
  );

  async function ensureActiveSession(): Promise<string> {
    if (activeSessionIdRef.current) {
      return activeSessionIdRef.current;
    }

    const created = await apiClient.createMeeting({
      sourceLang: sourceLangRef.current,
      targetLang: targetLangRef.current,
      directionMode: directionModeRef.current,
    });
    upsertSession(created);
    activeSessionIdRef.current = created.id;
    return created.id;
  }

  async function handleToggleListening() {
    setErrorMessage(null);
    setStatusNotice(null);

    if (captureStatus !== "idle") {
      await stopAllCapture(true);
      return;
    }

    try {
      await ensureActiveSession();
      const useFastSpeech =
        audioSourceRef.current === "mic" &&
        directionModeRef.current === "one_way" &&
        webSpeechSupported;

      if (useFastSpeech) {
        if (!speechControllerRef.current) {
          speechControllerRef.current = new LiveSpeechRecognitionController({
            onPhaseChange: (phase) => setCaptureStatus(phase),
            onInterimText: (text) => setInterimText(text),
            onFinalUtterance: (payload) => enqueueTranscriptUtterance(payload),
            onError: (msg) => {
              setActiveEngine(null);
              setErrorMessage(msg);
            },
            onFallbackToAudio: (reason) => {
              setStatusNotice(reason);
              void startAudioAiEngine("mic").catch((err) => {
                setErrorMessage(
                  err instanceof Error ? err.message : "Tidak dapat memulai penangkapan audio.",
                );
                setActiveEngine(null);
                setCaptureStatus("idle");
              });
            },
          });
        }
        setActiveEngine("fast_text");
        speechControllerRef.current.start(sourceLangRef.current);
      } else {
        await startAudioAiEngine(audioSourceRef.current);
      }
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) {
        router.push("/login");
        return;
      }
      setErrorMessage(
        error instanceof Error ? error.message : "Tidak dapat memulai penangkapan audio.",
      );
      setActiveEngine(null);
      setCaptureStatus("idle");
      setAudioLevel(0);
    }
  }

  async function handlePersistSettings(next: {
    sourceLang?: MeetingSourceLang;
    targetLang?: MeetingTargetLang;
    directionMode?: MeetingDirectionMode;
  }) {
    if (next.sourceLang) setSourceLang(next.sourceLang);
    if (next.targetLang) setTargetLang(next.targetLang);
    if (next.directionMode) setDirectionMode(next.directionMode);

    // If user switches between Satu Arah and Dua Arah while listening on Mic, switch engines smoothly.
    if (
      next.directionMode &&
      captureStatus !== "idle" &&
      audioSourceRef.current === "mic" &&
      webSpeechSupported
    ) {
      if (next.directionMode === "two_way" && activeEngine === "fast_text") {
        speechControllerRef.current?.stop(true);
        void startAudioAiEngine("mic");
      } else if (next.directionMode === "one_way" && activeEngine === "audio_ai") {
        await controllerRef.current?.stop(true);
        if (!speechControllerRef.current) {
          speechControllerRef.current = new LiveSpeechRecognitionController({
            onPhaseChange: (phase) => setCaptureStatus(phase),
            onInterimText: (text) => setInterimText(text),
            onFinalUtterance: (payload) => enqueueTranscriptUtterance(payload),
            onError: (msg) => {
              setActiveEngine(null);
              setErrorMessage(msg);
            },
            onFallbackToAudio: (reason) => {
              setStatusNotice(reason);
              void startAudioAiEngine("mic");
            },
          });
        }
        setActiveEngine("fast_text");
        speechControllerRef.current.start(next.sourceLang ?? sourceLangRef.current);
      }
    }

    if (!activeSession) return;
    try {
      const updated = await apiClient.updateMeeting(activeSession.id, next);
      upsertSession(updated);
    } catch {
      // Non-blocking: per-segment request also sends current refs
    }
  }

  async function handleSaveTitle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeSession) return;
    const trimmed = titleDraft.trim();
    if (!trimmed) return;

    try {
      const updated = await apiClient.updateMeeting(activeSession.id, { title: trimmed });
      upsertSession(updated);
      setIsEditingTitle(false);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Gagal memperbarui judul sesi.",
      );
    }
  }

  async function handleSummarize() {
    if (!activeSession || activeSession.segments.length === 0) return;
    setSummarizing(true);
    setErrorMessage(null);
    try {
      const updated = await apiClient.summarizeMeeting(activeSession.id);
      upsertSession(updated);
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) {
        router.push("/login");
        return;
      }
      setErrorMessage(
        error instanceof Error ? error.message : "Gagal membuat ringkasan sesi.",
      );
    } finally {
      setSummarizing(false);
    }
  }

  async function handleCopyTranscript() {
    if (!activeSession || activeSession.segments.length === 0) return;

    const text = activeSession.segments
      .map((seg) => {
        const lines = [
          `[#${seg.sequenceNo} - ${getLanguageDisplayName(seg.detectedLang)}]`,
          `Terjemahan: ${seg.translatedText}`,
          `Asli: ${seg.originalText}`,
        ];
        if (showPinyin && seg.romanization) {
          lines.push(`Pinyin: ${seg.romanization}`);
        }
        return lines.join("\n");
      })
      .join("\n\n");

    try {
      await navigator.clipboard.writeText(`${activeSession.title}\n\n${text}`);
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1800);
    } catch {
      // Ignore clipboard error
    }
  }

  const isListening = captureStatus !== "idle";
  const isRecordingSpeech = captureStatus === "recording";
  const segments = activeSession?.segments ?? [];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--line)] pb-5">
        <div className="min-w-0 flex-1">
          <p className="font-mono-meta text-[0.68rem] tracking-[0.06em] text-[var(--muted)] uppercase">
            Live Translate
          </p>

          {activeSession && isEditingTitle ? (
            <form onSubmit={handleSaveTitle} className="mt-1.5 flex flex-wrap items-center gap-2">
              <label htmlFor="meeting-title-edit" className="sr-only">
                Judul sesi Live Translate
              </label>
              <input
                id="meeting-title-edit"
                type="text"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                maxLength={160}
                autoFocus
                className="min-h-10 flex-1 rounded border border-[var(--line-strong)] bg-[var(--paper-card)] px-3 text-base text-[var(--ink)]"
              />
              <button type="submit" className="pill-primary min-h-10 px-4 py-1.5 text-xs">
                Simpan
              </button>
              <button
                type="button"
                onClick={() => setIsEditingTitle(false)}
                className="min-h-10 rounded-full border border-[var(--line)] px-3.5 text-xs font-medium text-[var(--muted)]"
              >
                Batal
              </button>
            </form>
          ) : (
            <div className="mt-1 flex items-center gap-2">
              <h1 className="font-editorial truncate text-2xl font-normal tracking-[-0.03em] text-[var(--ink)] sm:text-3xl">
                {activeSession ? activeSession.title : "Live Translate"}
              </h1>
              {activeSession ? (
                <button
                  type="button"
                  onClick={() => {
                    setTitleDraft(activeSession.title);
                    setIsEditingTitle(true);
                  }}
                  aria-label="Ubah judul sesi"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--line)] text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          )}

          <p className="mt-1.5 text-sm text-[var(--muted)]">
            VoiceSense otomatis mendeteksi suara dan menerjemahkan percakapan Mandarin, Bahasa
            Indonesia, dan English secara real-time.
          </p>
        </div>

        {activeSession ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={segments.length === 0 || isSummarizing}
              onClick={() => void handleSummarize()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--accent)] bg-[var(--accent-soft)] px-3.5 text-xs font-semibold text-[var(--accent)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--paper)] disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isSummarizing ? "Meringkas..." : "Ringkas Sesi"}</span>
            </button>

            <button
              type="button"
              disabled={segments.length === 0}
              onClick={() => void handleCopyTranscript()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--line-strong)] px-3.5 text-xs font-medium text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
            >
              {copiedAll ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
                  <span>Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Salin Semua</span>
                </>
              )}
            </button>

            {confirmDelete ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    await stopAllCapture(false);
                    await onDeleteActive(activeSession.id);
                    setConfirmDelete(false);
                  }}
                  className="inline-flex min-h-10 items-center rounded-full bg-[var(--danger)] px-3.5 text-xs font-semibold text-white"
                >
                  Ya, Hapus
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-10 rounded-full border border-[var(--line)] px-3 text-xs text-[var(--muted)]"
                >
                  Batal
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label="Hapus sesi Live Translate ini"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--line)] text-[var(--muted)] transition-colors hover:border-[var(--danger)] hover:text-[var(--danger)]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        ) : null}
      </div>

      {/* Primary Live Control Console */}
      <section aria-label="Kontrol pendengaran otomatis" className="editorial-sheet p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => void handleToggleListening()}
              className={`inline-flex min-h-12 items-center justify-center gap-2.5 rounded-full px-6 text-sm font-semibold transition-colors ${
                isListening
                  ? "bg-[var(--accent)] text-[#f4f0e7] hover:bg-[var(--accent-hover)]"
                  : "bg-[var(--cta-bg)] text-[var(--cta-ink)] hover:bg-[var(--cta-hover-bg)] hover:text-[#f4f0e7]"
              }`}
            >
              {isListening ? (
                <>
                  <Pause className="h-4 w-4" aria-hidden="true" />
                  <span>Jeda Mendengarkan</span>
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" aria-hidden="true" />
                  <span>Mulai Mendengarkan</span>
                </>
              )}
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                    isRecordingSpeech
                      ? "bg-[var(--accent)]"
                      : isListening
                        ? "bg-[var(--success)]"
                        : "bg-[var(--line-strong)]"
                  }`}
                />
                <span className="text-sm font-semibold text-[var(--ink)]">
                  {isRecordingSpeech
                    ? "Suara terdeteksi · Merekam..."
                    : isListening
                      ? "Siaga mendengarkan suara..."
                      : "Tidak aktif"}
                </span>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-3">
                {activeEngine === "fast_text" ? (
                  <span className="font-mono-meta rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[0.65rem] font-medium text-[var(--accent)]">
                    Mode Cepat · Teks Live
                  </span>
                ) : (
                  <div
                    aria-label="Level sinyal audio"
                    className="h-1.5 w-36 overflow-hidden rounded-full bg-[var(--paper-elevated)] sm:w-44"
                  >
                    <div
                      className={`h-full rounded-full transition-[width] duration-75 ${
                        isRecordingSpeech ? "bg-[var(--accent)]" : "bg-[var(--success)]"
                      }`}
                      style={{ width: `${Math.round(audioLevel * 100)}%` }}
                    />
                  </div>
                )}
                {pendingCount > 0 ? (
                  <span className="font-mono-meta text-[0.68rem] text-[var(--accent)]">
                    Menerjemahkan ({pendingCount})
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowAdvanced((prev) => !prev)}
            aria-expanded={showAdvanced}
            className="inline-flex min-h-10 items-center gap-1.5 self-start rounded-full border border-[var(--line)] px-3.5 text-xs font-medium text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] sm:self-center"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sensitivitas</span>
          </button>
        </div>

        {/* Audio Source & Language Configuration */}
        <div className="mt-5 grid gap-4 border-t border-[var(--line)] pt-5 md:grid-cols-2">
          <div>
            <p className="font-mono-meta mb-2 text-[0.66rem] tracking-[0.05em] text-[var(--muted)] uppercase">
              Sumber Audio {isListening ? "(jeda untuk mengubah)" : ""}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {SOURCE_OPTIONS.map((option) => {
                const selected = audioSource === option.value;
                const unavailable = option.value !== "mic" && !tabSupported;
                return (
                  <button
                    key={option.value}
                    type="button"
                    disabled={isListening || unavailable}
                    onClick={() => setAudioSource(option.value)}
                    title={unavailable ? "Audio tab hanya didukung browser desktop Chrome/Edge" : option.hint}
                    className={`flex min-h-11 flex-col items-center justify-center rounded border px-2 py-2 text-center transition-colors ${
                      selected
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-secondary)] hover:border-[var(--line-strong)]"
                    } disabled:opacity-50`}
                  >
                    <span className="flex items-center gap-1 text-xs font-semibold">
                      {option.value === "mic" ? (
                        <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : option.value === "tab" ? (
                        <MonitorSpeaker className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {option.label}
                    </span>
                  </button>
                );
              })}
            </div>
            {audioSource !== "mic" ? (
              <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
                Tips audio tab: saat jendela pilihan browser muncul, pilih tab Zoom/Google
                Meet/Teams/YouTube lalu centang <strong>Share tab audio / Bagikan audio tab</strong>.
              </p>
            ) : null}
          </div>

          <div className="space-y-3">
            <div>
              <label
                htmlFor="live-translate-pair"
                className="font-mono-meta mb-1.5 block text-[0.66rem] tracking-[0.05em] text-[var(--muted)] uppercase"
              >
                Bahasa Terjemahan
              </label>
              <div className="flex items-center gap-2">
                <select
                  id="live-translate-pair"
                  value={`${sourceLang}-${targetLang}`}
                  onChange={(e) => {
                    const selected = LIVE_TRANSLATE_PAIRS.find((p) => p.id === e.target.value);
                    if (selected) {
                      void handlePersistSettings({
                        sourceLang: selected.sourceLang,
                        targetLang: selected.targetLang,
                      });
                    }
                  }}
                  className="min-h-11 w-full rounded border border-[var(--line-strong)] bg-[var(--paper)] px-3 text-sm text-[var(--ink)]"
                >
                  {LIVE_TRANSLATE_PAIRS.map((pair) => (
                    <option key={pair.id} value={pair.id}>
                      {pair.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() =>
                    void handlePersistSettings({
                      sourceLang: targetLang,
                      targetLang: sourceLang,
                    })
                  }
                  title="Tukar arah bahasa"
                  aria-label="Tukar arah bahasa"
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded border border-[var(--line-strong)] bg-[var(--paper)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void handlePersistSettings({
                      directionMode: directionMode === "two_way" ? "one_way" : "two_way",
                    })
                  }
                  className={`min-h-9 rounded-full border px-3 text-xs font-medium transition-colors ${
                    directionMode === "two_way"
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "border-[var(--line)] text-[var(--muted)]"
                  }`}
                >
                  {directionMode === "two_way"
                    ? `Dua Arah (${getLanguageDisplayName(sourceLang)} ↔ ${getLanguageDisplayName(targetLang)})`
                    : `Satu Arah (${getLanguageDisplayName(sourceLang)} → ${getLanguageDisplayName(targetLang)})`}
                </button>
              </div>

              {sourceLang === "zh" || targetLang === "zh" ? (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink-secondary)]">
                  <input
                    type="checkbox"
                    checked={showPinyin}
                    onChange={(e) => setShowPinyin(e.target.checked)}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  Tampilkan Pinyin
                </label>
              ) : null}
            </div>
          </div>
        </div>

        {showAdvanced ? (
          <div className="mt-4 grid gap-4 rounded border border-[var(--line)] bg-[var(--paper-elevated)] p-4 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="vad-threshold" className="font-medium text-[var(--ink)]">
                  Ambang Deteksi Suara
                </label>
                <span className="font-mono-meta text-[var(--muted)]">
                  {speechThreshold.toFixed(3)}
                </span>
              </div>
              <input
                id="vad-threshold"
                type="range"
                min={0.008}
                max={0.045}
                step={0.002}
                value={speechThreshold}
                onChange={(e) => setSpeechThreshold(Number.parseFloat(e.target.value))}
                className="mt-2 w-full accent-[var(--accent)]"
              />
              <p className="mt-1 text-[0.72rem] text-[var(--muted)]">
                Geser kiri untuk suara pelan, geser kanan bila ruangan agak bising.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="vad-silence" className="font-medium text-[var(--ink)]">
                  Jeda Akhir Kalimat
                </label>
                <span className="font-mono-meta text-[var(--muted)]">
                  {(silenceHangoverMs / 1000).toFixed(2)} dtk
                </span>
              </div>
              <input
                id="vad-silence"
                type="range"
                min={350}
                max={1500}
                step={50}
                value={silenceHangoverMs}
                onChange={(e) => setSilenceHangoverMs(Number.parseInt(e.target.value, 10))}
                className="mt-2 w-full accent-[var(--accent)]"
              />
              <p className="mt-1 text-[0.72rem] text-[var(--muted)]">
                Berapa lama jeda hening sebelum segmen langsung dikirim untuk diterjemahkan.
              </p>
            </div>
          </div>
        ) : null}
      </section>

      {statusNotice ? (
        <div
          role="status"
          className="rounded border border-[var(--line-strong)] bg-[var(--paper-elevated)] px-4 py-3 text-sm text-[var(--ink-secondary)]"
        >
          {statusNotice}
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="rounded border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
        >
          {errorMessage}
        </div>
      ) : null}

      {activeSession?.summary ? (
        <MeetingSummaryPanel
          title={activeSession.title}
          summary={activeSession.summary}
          isRegenerating={isSummarizing}
          onRegenerate={() => void handleSummarize()}
        />
      ) : null}

      <TranscriptFeed
        segments={segments}
        showPinyin={showPinyin}
        pendingCount={pendingCount}
        isListening={isListening}
        interimText={interimText}
      />
    </div>
  );
}
