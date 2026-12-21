"use client";

import type { MeetingSourceLang } from "@/src/domain/entities/meeting";

interface BrowserSpeechRecognitionAlternative {
  readonly transcript: string;
  readonly confidence: number;
}

interface BrowserSpeechRecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: BrowserSpeechRecognitionAlternative | undefined;
}

interface BrowserSpeechRecognitionEvent {
  readonly resultIndex: number;
  readonly results: {
    readonly length: number;
    readonly [index: number]: BrowserSpeechRecognitionResult | undefined;
  };
}

interface BrowserSpeechRecognitionErrorEvent {
  readonly error: string;
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  lang: string;
  onstart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

export interface CapturedTranscriptPayload {
  readonly transcriptText: string;
  readonly detectedLang: MeetingSourceLang;
  readonly durationMs: number;
}

export interface LiveSpeechRecognitionCallbacks {
  readonly onPhaseChange: (phase: "idle" | "listening" | "recording") => void;
  readonly onInterimText: (text: string) => void;
  readonly onFinalUtterance: (payload: CapturedTranscriptPayload) => void;
  readonly onFallbackToAudio: (reason: string) => void;
  readonly onError: (message: string) => void;
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isWebSpeechSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export function toSpeechLocale(lang: MeetingSourceLang): string {
  switch (lang) {
    case "zh":
      return "zh-CN";
    case "id":
      return "id-ID";
    case "en":
      return "en-US";
  }
}

/**
 * Low-latency browser SpeechRecognition controller for Microphone + One-Way mode.
 * Streams real-time interim captions immediately as the user speaks and emits
 * finalized utterances as compact plain text (~100 bytes) for sub-second AI translation.
 */
export class LiveSpeechRecognitionController {
  private recognition: BrowserSpeechRecognition | null = null;
  private running = false;
  private currentLang: MeetingSourceLang = "zh";
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private utteranceStartedAt = 0;
  private lastInterim = "";

  constructor(private readonly callbacks: LiveSpeechRecognitionCallbacks) {}

  public isRunning(): boolean {
    return this.running;
  }

  public start(lang: MeetingSourceLang): void {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      this.callbacks.onFallbackToAudio("Browser does not support SpeechRecognition.");
      return;
    }

    this.stop(false);
    this.currentLang = lang;
    this.running = true;
    this.lastInterim = "";
    this.callbacks.onPhaseChange("listening");
    this.spawnRecognizer(Ctor);
  }

  public updateLanguage(lang: MeetingSourceLang): void {
    if (this.currentLang === lang) return;
    this.currentLang = lang;
    if (!this.running) return;
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    this.teardownCurrentInstance();
    this.callbacks.onInterimText("");
    this.spawnRecognizer(Ctor);
  }

  public stop(flushInterim = true): void {
    this.running = false;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }

    const pendingText = flushInterim ? this.lastInterim.trim() : "";
    this.lastInterim = "";
    this.callbacks.onInterimText("");

    this.teardownCurrentInstance();
    this.callbacks.onPhaseChange("idle");

    if (pendingText.length > 0) {
      const durationMs =
        this.utteranceStartedAt > 0 ? Math.max(300, Date.now() - this.utteranceStartedAt) : 1000;
      this.callbacks.onFinalUtterance({
        transcriptText: pendingText,
        detectedLang: this.currentLang,
        durationMs,
      });
    }
    this.utteranceStartedAt = 0;
  }

  private spawnRecognizer(Ctor: SpeechRecognitionCtor): void {
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.lang = toSpeechLocale(this.currentLang);

    rec.onstart = () => {
      if (this.running) {
        this.callbacks.onPhaseChange("listening");
      }
    };

    rec.onspeechstart = () => {
      if (!this.running) return;
      if (this.utteranceStartedAt === 0) {
        this.utteranceStartedAt = Date.now();
      }
      this.callbacks.onPhaseChange("recording");
    };

    rec.onspeechend = () => {
      if (this.running) {
        this.callbacks.onPhaseChange("listening");
      }
    };

    rec.onresult = (event) => {
      if (!this.running) return;
      let interimCombined = "";

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result?.[0]?.transcript?.trim() ?? "";
        if (!transcript) continue;

        if (result?.isFinal) {
          const durationMs =
            this.utteranceStartedAt > 0
              ? Math.max(300, Date.now() - this.utteranceStartedAt)
              : 1200;
          this.utteranceStartedAt = 0;
          this.lastInterim = "";
          this.callbacks.onInterimText("");
          this.callbacks.onPhaseChange("listening");
          this.callbacks.onFinalUtterance({
            transcriptText: transcript,
            detectedLang: this.currentLang,
            durationMs,
          });
        } else {
          if (this.utteranceStartedAt === 0) {
            this.utteranceStartedAt = Date.now();
          }
          interimCombined = interimCombined ? `${interimCombined} ${transcript}` : transcript;
        }
      }

      if (interimCombined) {
        this.lastInterim = interimCombined;
        this.callbacks.onPhaseChange("recording");
        this.callbacks.onInterimText(interimCombined);
      }
    };

    rec.onerror = (event) => {
      if (!this.running) return;
      const code = event.error;

      if (code === "no-speech" || code === "aborted") {
        // Benign pauses in continuous speech — onend will smoothly restart.
        return;
      }

      if (code === "not-allowed") {
        this.stop(false);
        this.callbacks.onError(
          "Microphone permission denied. Allow microphone access in your browser to start Live Translate.",
        );
        return;
      }

      if (code === "audio-capture") {
        this.stop(false);
        this.callbacks.onError("No microphone device was found on this device.");
        return;
      }

      // Network / service-not-allowed / language-not-supported -> seamlessly fall back to Gemini Audio.
      this.stop(false);
      this.callbacks.onFallbackToAudio(
        "Browser live speech recognition is unavailable right now. Switched automatically to Audio AI mode.",
      );
    };

    rec.onend = () => {
      if (!this.running) return;
      // Chrome automatically ends continuous recognition periodically; restart cleanly.
      this.restartTimer = setTimeout(() => {
        if (!this.running) return;
        const NextCtor = getSpeechRecognitionCtor();
        if (NextCtor) {
          this.spawnRecognizer(NextCtor);
        }
      }, 150);
    };

    this.recognition = rec;
    try {
      rec.start();
    } catch {
      this.stop(false);
      this.callbacks.onFallbackToAudio(
        "Could not start browser live speech mode. Switched automatically to Audio AI mode.",
      );
    }
  }

  private teardownCurrentInstance(): void {
    const rec = this.recognition;
    this.recognition = null;
    if (!rec) return;

    rec.onstart = null;
    rec.onspeechstart = null;
    rec.onspeechend = null;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try {
      rec.abort();
    } catch {
      // Ignore abort errors on already stopped recognizer
    }
  }
}
