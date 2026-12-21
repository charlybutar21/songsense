import {
  formatDefaultMeetingTitle,
  MAX_MEETING_TITLE_LENGTH,
  type MeetingDirectionMode,
  type MeetingSessionDetail,
  type MeetingSourceLang,
  type MeetingTargetLang,
} from "@/src/domain/entities/meeting";
import { ValidationError } from "@/src/domain/errors/domain-error";
import type { ClockPort, IdGeneratorPort, MeetingSessionRepository } from "@/src/domain/ports";

export interface CreateMeetingSessionInput {
  readonly userId: string;
  readonly title?: string;
  readonly sourceLang?: MeetingSourceLang;
  readonly targetLang?: MeetingTargetLang;
  readonly directionMode?: MeetingDirectionMode;
}

export class CreateMeetingSessionUseCase {
  constructor(
    private readonly meetingRepo: MeetingSessionRepository,
    private readonly idGenerator: IdGeneratorPort,
    private readonly clock: ClockPort,
  ) {}

  public async execute(input: CreateMeetingSessionInput): Promise<MeetingSessionDetail> {
    const now = this.clock.now();
    const rawTitle = input.title?.trim() ?? "";

    if (rawTitle.length > MAX_MEETING_TITLE_LENGTH) {
      throw new ValidationError(
        `Judul meeting maksimal ${MAX_MEETING_TITLE_LENGTH} karakter.`,
        { title: `Maksimal ${MAX_MEETING_TITLE_LENGTH} karakter.` },
      );
    }

    const title = rawTitle.length > 0 ? rawTitle : formatDefaultMeetingTitle(now);

    return this.meetingRepo.createSession({
      id: this.idGenerator.nextId(),
      userId: input.userId,
      title,
      sourceLang: input.sourceLang ?? "zh",
      targetLang: input.targetLang ?? "id",
      directionMode: input.directionMode ?? "two_way",
      now,
    });
  }
}
