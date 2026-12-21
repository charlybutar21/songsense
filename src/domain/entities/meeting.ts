export type MeetingDirectionMode = "one_way" | "two_way";
export type MeetingAudioSource = "mic" | "tab" | "mixed";
export type MeetingSourceLang = "zh" | "en" | "ja" | "ko" | "auto";
export type MeetingTargetLang = "id" | "en";

export const MAX_AUDIO_BASE64_LENGTH = 5_500_000;
export const MAX_MEETING_TITLE_LENGTH = 160;
export const MAX_MEETING_CONTEXT_SEGMENTS = 5;

export const ALLOWED_AUDIO_MIME_TYPES = new Set<string>([
  "audio/wav",
  "audio/x-wav",
  "audio/webm",
  "audio/mp4",
  "audio/ogg",
  "audio/mpeg",
]);

export interface MeetingSummary {
  readonly overview: string;
  readonly keyPoints: readonly string[];
  readonly decisions: readonly string[];
  readonly actionItems: readonly string[];
}

export interface MeetingSegment {
  readonly id: string;
  readonly sessionId: string;
  readonly sequenceNo: number;
  readonly detectedLang: string;
  readonly originalText: string;
  readonly romanization: string | null;
  readonly translatedText: string;
  readonly audioSource: MeetingAudioSource;
  readonly durationMs: number;
  readonly llmModel: string;
  readonly createdAt: Date;
}

export interface MeetingSessionSummary {
  readonly id: string;
  readonly title: string;
  readonly sourceLang: MeetingSourceLang;
  readonly targetLang: MeetingTargetLang;
  readonly directionMode: MeetingDirectionMode;
  readonly segmentCount: number;
  readonly hasSummary: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface MeetingSessionDetail extends MeetingSessionSummary {
  readonly summary: MeetingSummary | null;
  readonly segments: readonly MeetingSegment[];
}

export interface MeetingContextTurn {
  readonly detectedLang: string;
  readonly originalText: string;
  readonly translatedText: string;
}

export function normalizeAudioMimeType(rawMimeType: string): string {
  return rawMimeType.split(";")[0]?.trim().toLowerCase() ?? "";
}

export function parseSourceLang(value: string): MeetingSourceLang {
  if (value === "zh" || value === "en" || value === "ja" || value === "ko" || value === "auto") {
    return value;
  }
  return "zh";
}

export function parseTargetLang(value: string): MeetingTargetLang {
  return value === "en" ? "en" : "id";
}

export function parseDirectionMode(value: string): MeetingDirectionMode {
  return value === "one_way" ? "one_way" : "two_way";
}

export function parseAudioSource(value: string): MeetingAudioSource {
  if (value === "tab" || value === "mixed") {
    return value;
  }
  return "mic";
}

export function formatDefaultMeetingTitle(now: Date): string {
  try {
    const formatted = new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(now);
    return `Meeting ${formatted}`;
  } catch {
    return `Meeting ${now.toISOString().slice(0, 16).replace("T", " ")}`;
  }
}

export function getLanguageDisplayName(code: string): string {
  const normalized = code.trim().toLowerCase();
  switch (normalized) {
    case "zh":
    case "zh-cn":
    case "zh-tw":
    case "zh-hans":
    case "zh-hant":
      return "Mandarin";
    case "id":
    case "id-id":
      return "Indonesia";
    case "en":
    case "en-us":
    case "en-gb":
      return "Inggris";
    case "ja":
      return "Jepang";
    case "ko":
      return "Korea";
    case "auto":
      return "Otomatis";
    default:
      return code.toUpperCase();
  }
}
