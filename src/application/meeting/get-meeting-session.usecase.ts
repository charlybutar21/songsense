import type { MeetingSessionDetail } from "@/src/domain/entities/meeting";
import { NotFoundError } from "@/src/domain/errors/domain-error";
import type { MeetingSessionRepository } from "@/src/domain/ports";

export class GetMeetingSessionUseCase {
  constructor(private readonly meetingRepo: MeetingSessionRepository) {}

  public async execute(input: {
    readonly userId: string;
    readonly sessionId: string;
  }): Promise<MeetingSessionDetail> {
    const session = await this.meetingRepo.findByIdForUser(input.sessionId, input.userId);
    if (!session) {
      throw new NotFoundError("Sesi meeting tidak ditemukan.");
    }
    return session;
  }
}
