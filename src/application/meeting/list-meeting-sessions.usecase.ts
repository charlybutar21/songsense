import type { MeetingSessionListPage, MeetingSessionRepository } from "@/src/domain/ports";

export interface ListMeetingSessionsInput {
  readonly userId: string;
  readonly query?: string;
  readonly cursor?: string;
  readonly limit?: number;
}

export class ListMeetingSessionsUseCase {
  constructor(private readonly meetingRepo: MeetingSessionRepository) {}

  public async execute(input: ListMeetingSessionsInput): Promise<MeetingSessionListPage> {
    const clampedLimit = Math.min(Math.max(input.limit ?? 20, 1), 50);
    const cleanedQuery = input.query?.trim() || undefined;

    return this.meetingRepo.listByUser({
      userId: input.userId,
      query: cleanedQuery,
      cursor: input.cursor,
      limit: clampedLimit,
    });
  }
}
