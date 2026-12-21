import type { MeetingSessionDetail } from "@/src/domain/entities/meeting";
import { NotFoundError, ValidationError } from "@/src/domain/errors/domain-error";
import type {
  ClockPort,
  MeetingSessionRepository,
  MeetingSummarizerPort,
  RateLimiterPort,
} from "@/src/domain/ports";

export interface SummarizeMeetingDeps {
  readonly meetingRepo: MeetingSessionRepository;
  readonly summarizer: MeetingSummarizerPort;
  readonly rateLimiter: RateLimiterPort;
  readonly clock: ClockPort;
}

export class SummarizeMeetingUseCase {
  constructor(private readonly deps: SummarizeMeetingDeps) {}

  public async execute(input: {
    readonly userId: string;
    readonly sessionId: string;
    readonly rateLimitScope?: string;
  }): Promise<MeetingSessionDetail> {
    const session = await this.deps.meetingRepo.findByIdForUser(input.sessionId, input.userId);
    if (!session) {
      throw new NotFoundError("Live Translate session was not found.");
    }

    if (session.segments.length === 0) {
      throw new ValidationError("There are no transcript segments in this session to summarize.");
    }

    await this.deps.rateLimiter.consumeOrThrow({
      userId: input.userId,
      action: input.rateLimitScope
        ? `meeting_summary:${input.rateLimitScope}`
        : "meeting_summary",
      maxRequests: 10,
      windowSeconds: 600,
    });

    const result = await this.deps.summarizer.summarize({
      title: session.title,
      targetLang: session.targetLang,
      segments: session.segments.map((seg) => ({
        detectedLang: seg.detectedLang,
        originalText: seg.originalText,
        translatedText: seg.translatedText,
      })),
    });

    const updated = await this.deps.meetingRepo.saveSummaryForUser({
      sessionId: input.sessionId,
      userId: input.userId,
      summary: result.summary,
      now: this.deps.clock.now(),
    });

    if (!updated) {
      throw new NotFoundError("Live Translate session was not found.");
    }

    return updated;
  }
}
