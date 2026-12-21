import type {
  MeetingAudioSource,
  MeetingContextTurn,
  MeetingDirectionMode,
  MeetingSegment,
  MeetingSessionDetail,
  MeetingSessionSummary,
  MeetingSourceLang,
  MeetingSummary,
  MeetingTargetLang,
} from "@/src/domain/entities/meeting";
import type {
  CanonicalTranslation,
  DetectionConfidence,
  SongLookupCandidate,
  SongMeaning,
  UserHistoryDetail,
  UserHistorySummary,
} from "@/src/domain/entities/translation";
import type { HistorySortOption } from "@/src/domain/services/history-organizer.service";
import type { IndexedTranslationEntry } from "@/src/domain/services/line-alignment.service";
import type { NormalizedLyrics } from "@/src/domain/value-objects/normalized-lyrics";

export interface AiTranslationRequest {
  readonly lyrics: NormalizedLyrics;
  readonly targetLang: string;
  readonly lookupCandidates: readonly SongLookupCandidate[];
}

export interface AiTranslationResult {
  readonly detectedTitle: string;
  readonly detectedArtist: string;
  readonly detectedReleaseYear: number | null;
  readonly detectionConfidence: DetectionConfidence;
  readonly lines: readonly IndexedTranslationEntry[];
  readonly songMeaning: SongMeaning;
  readonly modelUsed: string;
}

export interface LyricTranslatorPort {
  translate(request: AiTranslationRequest): Promise<AiTranslationResult>;
}

export interface SongLookupPort {
  findCandidates(snippets: readonly string[]): Promise<readonly SongLookupCandidate[]>;
}

export interface TranslationCatalogRepository {
  findCanonicalByHash(lyricsHash: string, targetLang: string): Promise<CanonicalTranslation | null>;
  save(translation: CanonicalTranslation): Promise<CanonicalTranslation>;
}

export interface HistoryListPage {
  readonly items: readonly UserHistorySummary[];
  readonly nextCursor: string | null;
  readonly totalCount: number;
}

export interface AttachUserHistoryInput {
  readonly id: string;
  readonly userId: string;
  readonly translationId: string;
  readonly idempotencyKey: string | null;
  readonly now: Date;
}

export interface UserHistoryRepository {
  findByIdempotencyKey(userId: string, idempotencyKey: string): Promise<UserHistoryDetail | null>;
  findActiveByUserAndTranslation(
    userId: string,
    translationId: string,
  ): Promise<UserHistoryDetail | null>;
  attachOrTouch(input: AttachUserHistoryInput): Promise<UserHistoryDetail>;
  listByUser(params: {
    readonly userId: string;
    readonly query?: string;
    readonly cursor?: string;
    readonly limit: number;
    readonly sort?: HistorySortOption;
  }): Promise<HistoryListPage>;
  findByIdForUser(historyId: string, userId: string): Promise<UserHistoryDetail | null>;
  updateMetadataForUser(params: {
    readonly historyId: string;
    readonly userId: string;
    readonly customTitle: string;
    readonly customArtist: string;
    readonly customReleaseYear: number | null;
    readonly now: Date;
  }): Promise<UserHistoryDetail | null>;
  softDeleteForUser(params: {
    readonly historyId: string;
    readonly userId: string;
    readonly now: Date;
  }): Promise<boolean>;
}

export interface RateLimiterPort {
  consumeOrThrow(params: {
    readonly userId: string;
    readonly action: string;
    readonly maxRequests: number;
    readonly windowSeconds: number;
  }): Promise<void>;
}

export interface AuthenticatedUser {
  readonly id: string;
  readonly name: string;
  readonly email: string;
}

export interface AuthSessionPort {
  getSessionUser(headers: Headers): Promise<AuthenticatedUser | null>;
}

export interface IdGeneratorPort {
  nextId(): string;
}

export interface ClockPort {
  now(): Date;
}

export interface SpeechInterpretRequest {
  readonly audioBase64: string;
  readonly mimeType: string;
  readonly sourceLang: MeetingSourceLang;
  readonly targetLang: MeetingTargetLang;
  readonly directionMode: MeetingDirectionMode;
  readonly recentContext: readonly MeetingContextTurn[];
}

export interface TextUtteranceTranslateRequest {
  readonly transcriptText: string;
  readonly detectedLang?: string;
  readonly sourceLang: MeetingSourceLang;
  readonly targetLang: MeetingTargetLang;
  readonly directionMode: MeetingDirectionMode;
  readonly recentContext: readonly MeetingContextTurn[];
}

export interface SpeechInterpretResult {
  readonly isSpeech: boolean;
  readonly detectedLang: string;
  readonly originalText: string;
  readonly romanization: string | null;
  readonly translatedText: string;
  readonly modelUsed: string;
}

export interface SpeechInterpreterPort {
  interpret(request: SpeechInterpretRequest): Promise<SpeechInterpretResult>;
  translateText?(request: TextUtteranceTranslateRequest): Promise<SpeechInterpretResult>;
}

export interface MeetingSummaryRequest {
  readonly title: string;
  readonly targetLang: MeetingTargetLang;
  readonly segments: readonly MeetingContextTurn[];
}

export interface MeetingSummaryResult {
  readonly summary: MeetingSummary;
  readonly modelUsed: string;
}

export interface MeetingSummarizerPort {
  summarize(request: MeetingSummaryRequest): Promise<MeetingSummaryResult>;
}

export interface MeetingSessionListPage {
  readonly items: readonly MeetingSessionSummary[];
  readonly nextCursor: string | null;
}

export interface CreateMeetingSessionRecord {
  readonly id: string;
  readonly userId: string;
  readonly title: string;
  readonly sourceLang: MeetingSourceLang;
  readonly targetLang: MeetingTargetLang;
  readonly directionMode: MeetingDirectionMode;
  readonly now: Date;
}

export interface AppendMeetingSegmentRecord {
  readonly id: string;
  readonly sessionId: string;
  readonly userId: string;
  readonly idempotencyKey: string | null;
  readonly detectedLang: string;
  readonly originalText: string;
  readonly romanization: string | null;
  readonly translatedText: string;
  readonly audioSource: MeetingAudioSource;
  readonly durationMs: number;
  readonly llmModel: string;
  readonly now: Date;
}

export interface MeetingSessionRepository {
  createSession(input: CreateMeetingSessionRecord): Promise<MeetingSessionDetail>;
  listByUser(params: {
    readonly userId: string;
    readonly query?: string;
    readonly cursor?: string;
    readonly limit: number;
  }): Promise<MeetingSessionListPage>;
  findByIdForUser(sessionId: string, userId: string): Promise<MeetingSessionDetail | null>;
  findSummaryByIdForUser(sessionId: string, userId: string): Promise<MeetingSessionSummary | null>;
  findSegmentByIdempotencyKey(
    userId: string,
    idempotencyKey: string,
  ): Promise<MeetingSegment | null>;
  listRecentContextSegments(
    sessionId: string,
    userId: string,
    limit: number,
  ): Promise<readonly MeetingContextTurn[]>;
  appendSegment(input: AppendMeetingSegmentRecord): Promise<MeetingSegment>;
  updateSessionForUser(params: {
    readonly sessionId: string;
    readonly userId: string;
    readonly title?: string;
    readonly sourceLang?: MeetingSourceLang;
    readonly targetLang?: MeetingTargetLang;
    readonly directionMode?: MeetingDirectionMode;
    readonly now: Date;
  }): Promise<MeetingSessionDetail | null>;
  saveSummaryForUser(params: {
    readonly sessionId: string;
    readonly userId: string;
    readonly summary: MeetingSummary;
    readonly now: Date;
  }): Promise<MeetingSessionDetail | null>;
  softDeleteForUser(params: {
    readonly sessionId: string;
    readonly userId: string;
    readonly now: Date;
  }): Promise<boolean>;
}
