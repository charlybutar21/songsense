import {
  MAX_MEETING_TITLE_LENGTH,
  type MeetingDirectionMode,
  type MeetingSessionDetail,
  type MeetingSourceLang,
  type MeetingTargetLang,
} from "@/src/domain/entities/meeting";
import { NotFoundError, ValidationError } from "@/src/domain/errors/domain-error";
import type { ClockPort, MeetingSessionRepository } from "@/src/domain/ports";

export interface UpdateMeetingSessionInput {
  readonly userId: string;
  readonly sessionId: string;
  readonly title?: string;
  readonly sourceLang?: MeetingSourceLang;
  readonly targetLang?: MeetingTargetLang;
  readonly directionMode?: MeetingDirectionMode;
}

export class UpdateMeetingSessionUseCase {
  constructor(
    private readonly meetingRepo: MeetingSessionRepository,
    private readonly clock: ClockPort,
  ) {}

  public async execute(input: UpdateMeetingSessionInput): Promise<MeetingSessionDetail> {
    let cleanedTitle: string | undefined;

    if (input.title !== undefined) {
      cleanedTitle = input.title.trim();
      if (cleanedTitle.length === 0) {
        throw new ValidationError("Judul meeting tidak boleh kosong.", {
          title: "Judul wajib diisi.",
        });
      }
      if (cleanedTitle.length > MAX_MEETING_TITLE_LENGTH) {
        throw new ValidationError(
          `Judul meeting maksimal ${MAX_MEETING_TITLE_LENGTH} karakter.`,
          { title: `Maksimal ${MAX_MEETING_TITLE_LENGTH} karakter.` },
        );
      }
    }

    const updated = await this.meetingRepo.updateSessionForUser({
      sessionId: input.sessionId,
      userId: input.userId,
      title: cleanedTitle,
      sourceLang: input.sourceLang,
      targetLang: input.targetLang,
      directionMode: input.directionMode,
      now: this.clock.now(),
    });

    if (!updated) {
      throw new NotFoundError("Sesi meeting tidak ditemukan.");
    }

    return updated;
  }
}
