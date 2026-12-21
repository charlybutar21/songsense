import {
  ALLOWED_AUDIO_MIME_TYPES,
  MAX_AUDIO_BASE64_LENGTH,
  MAX_MEETING_CONTEXT_SEGMENTS,
  normalizeAudioMimeType,
  type MeetingAudioSource,
  type MeetingDirectionMode,
  type MeetingSegment,
  type MeetingSourceLang,
  type MeetingTargetLang,
} from "@/src/domain/entities/meeting";
import { NotFoundError, ValidationError } from "@/src/domain/errors/domain-error";
import type {
  ClockPort,
  IdGeneratorPort,
  MeetingSessionRepository,
  RateLimiterPort,
  SpeechInterpreterPort,
} from "@/src/domain/ports";

export interface InterpretMeetingAudioInput {
  readonly userId: string;
  readonly sessionId: string;
  readonly audioBase64?: string;
  readonly mimeType?: string;
  readonly transcriptText?: string;
  readonly detectedLang?: string;
  readonly audioSource: MeetingAudioSource;
  readonly durationMs: number;
  readonly sourceLang?: MeetingSourceLang;
  readonly targetLang?: MeetingTargetLang;
  readonly directionMode?: MeetingDirectionMode;
  readonly idempotencyKey?: string | null;
  readonly rateLimitScope?: string;
}

export interface InterpretMeetingAudioOutput {
  readonly skipped: boolean;
  readonly reason?: "NO_SPEECH";
  readonly segment: MeetingSegment | null;
  readonly created: boolean;
}

export interface InterpretMeetingAudioDeps {
  readonly meetingRepo: MeetingSessionRepository;
  readonly interpreter: SpeechInterpreterPort;
  readonly rateLimiter: RateLimiterPort;
  readonly idGenerator: IdGeneratorPort;
  readonly clock: ClockPort;
}

export class InterpretMeetingAudioUseCase {
  constructor(private readonly deps: InterpretMeetingAudioDeps) {}

  public async execute(input: InterpretMeetingAudioInput): Promise<InterpretMeetingAudioOutput> {
    const cleanedKey = input.idempotencyKey?.trim() || null;
    const cleanedTranscript = input.transcriptText?.trim() ?? "";
    const isTextMode = cleanedTranscript.length > 0;

    let normalizedMime = "";
    let cleanedAudio = "";

    if (isTextMode) {
      if (cleanedTranscript.length > 2_000) {
        throw new ValidationError("Transcript text is too long.", {
          transcriptText: "Maximum 2,000 characters per segment.",
        });
      }
    } else {
      normalizedMime = normalizeAudioMimeType(input.mimeType ?? "");
      if (!ALLOWED_AUDIO_MIME_TYPES.has(normalizedMime)) {
        throw new ValidationError("Unsupported audio format.", {
          mimeType: "Use audio/wav, audio/webm, audio/mp4, or audio/ogg.",
        });
      }

      cleanedAudio = input.audioBase64?.trim() ?? "";
      if (cleanedAudio.length < 32) {
        throw new ValidationError("Audio clip is empty or too short.", {
          audioBase64: "Recording is too short to process.",
        });
      }

      if (cleanedAudio.length > MAX_AUDIO_BASE64_LENGTH) {
        throw new ValidationError("Audio segment exceeds maximum size.", {
          audioBase64: "Keep speech segments under 15 seconds.",
        });
      }
    }

    const [session, existingSegment, recentContext] = await Promise.all([
      this.deps.meetingRepo.findSummaryByIdForUser(input.sessionId, input.userId),
      cleanedKey
        ? this.deps.meetingRepo.findSegmentByIdempotencyKey(input.userId, cleanedKey)
        : Promise.resolve(null),
      this.deps.meetingRepo.listRecentContextSegments(
        input.sessionId,
        input.userId,
        MAX_MEETING_CONTEXT_SEGMENTS,
      ),
    ]);

    if (!session) {
      throw new NotFoundError("Live Translate session was not found.");
    }

    if (existingSegment && existingSegment.sessionId === input.sessionId) {
      return {
        skipped: false,
        segment: existingSegment,
        created: false,
      };
    }

    await this.deps.rateLimiter.consumeOrThrow({
      userId: input.userId,
      action: input.rateLimitScope
        ? `live_interpret:${input.rateLimitScope}`
        : "live_interpret",
      maxRequests: 40,
      windowSeconds: 60,
    });

    const interpreted =
      isTextMode && this.deps.interpreter.translateText
        ? await this.deps.interpreter.translateText({
            transcriptText: cleanedTranscript,
            detectedLang: input.detectedLang,
            sourceLang: input.sourceLang ?? session.sourceLang,
            targetLang: input.targetLang ?? session.targetLang,
            directionMode: input.directionMode ?? session.directionMode,
            recentContext,
          })
        : await this.deps.interpreter.interpret({
            audioBase64: cleanedAudio,
            mimeType: normalizedMime,
            sourceLang: input.sourceLang ?? session.sourceLang,
            targetLang: input.targetLang ?? session.targetLang,
            directionMode: input.directionMode ?? session.directionMode,
            recentContext,
          });

    if (!interpreted.isSpeech) {
      return {
        skipped: true,
        reason: "NO_SPEECH",
        segment: null,
        created: false,
      };
    }

    const saved = await this.deps.meetingRepo.appendSegment({
      id: this.deps.idGenerator.nextId(),
      sessionId: input.sessionId,
      userId: input.userId,
      idempotencyKey: cleanedKey,
      detectedLang: interpreted.detectedLang,
      originalText: interpreted.originalText,
      romanization: interpreted.romanization,
      translatedText: interpreted.translatedText,
      audioSource: input.audioSource,
      durationMs: Math.max(0, Math.round(input.durationMs)),
      llmModel: interpreted.modelUsed,
      now: this.deps.clock.now(),
    });

    return {
      skipped: false,
      segment: saved,
      created: true,
    };
  }
}
