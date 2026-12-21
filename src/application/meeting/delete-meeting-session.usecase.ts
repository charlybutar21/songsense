import { NotFoundError } from "@/src/domain/errors/domain-error";
import type { ClockPort, MeetingSessionRepository } from "@/src/domain/ports";

export class DeleteMeetingSessionUseCase {
  constructor(
    private readonly meetingRepo: MeetingSessionRepository,
    private readonly clock: ClockPort,
  ) {}

  public async execute(input: {
    readonly userId: string;
    readonly sessionId: string;
  }): Promise<void> {
    const deleted = await this.meetingRepo.softDeleteForUser({
      sessionId: input.sessionId,
      userId: input.userId,
      now: this.clock.now(),
    });

    if (!deleted) {
      throw new NotFoundError("Sesi meeting tidak ditemukan.");
    }
  }
}
