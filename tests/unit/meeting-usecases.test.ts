import { describe, expect, it, vi } from "vitest";
import { InterpretMeetingAudioUseCase } from "@/src/application/meeting/interpret-meeting-audio.usecase";
import { SummarizeMeetingUseCase } from "@/src/application/meeting/summarize-meeting.usecase";
import type { MeetingSessionDetail } from "@/src/domain/entities/meeting";
import { NotFoundError, ValidationError } from "@/src/domain/errors/domain-error";
import type {
  MeetingSessionRepository,
  MeetingSummarizerPort,
  RateLimiterPort,
  SpeechInterpreterPort,
} from "@/src/domain/ports";

function createMockRepo(session: MeetingSessionDetail | null): MeetingSessionRepository {
  return {
    createSession: vi.fn(),
    listByUser: vi.fn(),
    findByIdForUser: vi.fn().mockResolvedValue(session),
    findSummaryByIdForUser: vi.fn().mockResolvedValue(session),
    findSegmentByIdempotencyKey: vi.fn().mockResolvedValue(null),
    listRecentContextSegments: vi.fn().mockResolvedValue([]),
    appendSegment: vi.fn().mockImplementation(async (input) => ({
      id: input.id,
      sessionId: input.sessionId,
      sequenceNo: 1,
      detectedLang: input.detectedLang,
      originalText: input.originalText,
      romanization: input.romanization,
      translatedText: input.translatedText,
      audioSource: input.audioSource,
      durationMs: input.durationMs,
      llmModel: input.llmModel,
      createdAt: input.now,
    })),
    updateSessionForUser: vi.fn(),
    saveSummaryForUser: vi.fn().mockImplementation(async ({ summary }) =>
      session ? { ...session, hasSummary: true, summary } : null,
    ),
    softDeleteForUser: vi.fn(),
  };
}

const VALID_AUDIO_B64 = "UklGRiQAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQAAAAA=";

const SAMPLE_SESSION: MeetingSessionDetail = {
  id: "sess-1",
  title: "Weekly Sync Beijing",
  sourceLang: "zh",
  targetLang: "id",
  directionMode: "two_way",
  segmentCount: 0,
  hasSummary: false,
  summary: null,
  segments: [],
  createdAt: new Date("2026-12-21T10:00:00Z"),
  updatedAt: new Date("2026-12-21T10:00:00Z"),
};

describe("Meeting Use Cases", () => {
  it("rejects unsupported audio mime types before calling AI", async () => {
    const repo = createMockRepo(SAMPLE_SESSION);
    const interpreter: SpeechInterpreterPort = { interpret: vi.fn() };
    const rateLimiter: RateLimiterPort = { consumeOrThrow: vi.fn() };

    const useCase = new InterpretMeetingAudioUseCase({
      meetingRepo: repo,
      interpreter,
      rateLimiter,
      idGenerator: { nextId: () => "seg-1" },
      clock: { now: () => new Date("2026-12-21T10:01:00Z") },
    });

    await expect(
      useCase.execute({
        userId: "user-1",
        sessionId: "sess-1",
        audioBase64: VALID_AUDIO_B64,
        mimeType: "application/pdf",
        audioSource: "mic",
        durationMs: 1200,
      }),
    ).rejects.toThrow(ValidationError);

    expect(interpreter.interpret).not.toHaveBeenCalled();
  });

  it("enforces anti-IDOR when session does not belong to user", async () => {
    const repo = createMockRepo(null);
    const interpreter: SpeechInterpreterPort = { interpret: vi.fn() };
    const rateLimiter: RateLimiterPort = { consumeOrThrow: vi.fn() };

    const useCase = new InterpretMeetingAudioUseCase({
      meetingRepo: repo,
      interpreter,
      rateLimiter,
      idGenerator: { nextId: () => "seg-1" },
      clock: { now: () => new Date() },
    });

    await expect(
      useCase.execute({
        userId: "attacker",
        sessionId: "sess-1",
        audioBase64: VALID_AUDIO_B64,
        mimeType: "audio/wav",
        audioSource: "tab",
        durationMs: 1500,
      }),
    ).rejects.toThrow(NotFoundError);
  });

  it("skips saving to D1 when interpreter classifies audio as NO_SPEECH", async () => {
    const repo = createMockRepo(SAMPLE_SESSION);
    const interpreter: SpeechInterpreterPort = {
      interpret: vi.fn().mockResolvedValue({
        isSpeech: false,
        detectedLang: "unknown",
        originalText: "",
        romanization: null,
        translatedText: "",
        modelUsed: "gemini-flash-latest",
      }),
    };
    const rateLimiter: RateLimiterPort = { consumeOrThrow: vi.fn() };

    const useCase = new InterpretMeetingAudioUseCase({
      meetingRepo: repo,
      interpreter,
      rateLimiter,
      idGenerator: { nextId: () => "seg-1" },
      clock: { now: () => new Date() },
    });

    const out = await useCase.execute({
      userId: "user-1",
      sessionId: "sess-1",
      audioBase64: VALID_AUDIO_B64,
      mimeType: "audio/wav",
      audioSource: "mic",
      durationMs: 900,
    });

    expect(out.skipped).toBe(true);
    expect(out.reason).toBe("NO_SPEECH");
    expect(out.segment).toBeNull();
    expect(repo.appendSegment).not.toHaveBeenCalled();
  });

  it("uses fast text translation path when transcriptText is provided without audioBase64", async () => {
    const repo = createMockRepo(SAMPLE_SESSION);
    const interpreter: SpeechInterpreterPort = {
      interpret: vi.fn(),
      translateText: vi.fn().mockResolvedValue({
        isSpeech: true,
        detectedLang: "zh",
        originalText: "没问题",
        romanization: "Méi wèntí",
        translatedText: "Tidak masalah",
        modelUsed: "gemini-2.5-flash",
      }),
    };
    const rateLimiter: RateLimiterPort = { consumeOrThrow: vi.fn() };

    const useCase = new InterpretMeetingAudioUseCase({
      meetingRepo: repo,
      interpreter,
      rateLimiter,
      idGenerator: { nextId: () => "seg-text-1" },
      clock: { now: () => new Date("2026-12-21T10:02:00Z") },
    });

    const out = await useCase.execute({
      userId: "user-1",
      sessionId: "sess-1",
      transcriptText: "没问题",
      detectedLang: "zh",
      audioSource: "mic",
      durationMs: 800,
      sourceLang: "zh",
      targetLang: "id",
      directionMode: "one_way",
    });

    expect(out.skipped).toBe(false);
    expect(out.segment?.translatedText).toBe("Tidak masalah");
    expect(interpreter.translateText).toHaveBeenCalledTimes(1);
    expect(interpreter.interpret).not.toHaveBeenCalled();
  });

  it("rejects summarizing a meeting session with zero segments", async () => {
    const repo = createMockRepo(SAMPLE_SESSION);
    const summarizer: MeetingSummarizerPort = { summarize: vi.fn() };
    const rateLimiter: RateLimiterPort = { consumeOrThrow: vi.fn() };

    const useCase = new SummarizeMeetingUseCase({
      meetingRepo: repo,
      summarizer,
      rateLimiter,
      clock: { now: () => new Date() },
    });

    await expect(
      useCase.execute({ userId: "user-1", sessionId: "sess-1" }),
    ).rejects.toThrow(ValidationError);

    expect(summarizer.summarize).not.toHaveBeenCalled();
  });
});
