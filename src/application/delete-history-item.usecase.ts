import { NotFoundError } from "@/src/domain/errors/domain-error";
import type { ClockPort, UserHistoryRepository } from "@/src/domain/ports";

export class DeleteHistoryItemUseCase {
  constructor(
    private readonly historyRepo: UserHistoryRepository,
    private readonly clock: ClockPort,
  ) {}

  public async execute(params: {
    readonly userId: string;
    readonly historyId: string;
  }): Promise<void> {
    const deleted = await this.historyRepo.softDeleteForUser({
      historyId: params.historyId,
      userId: params.userId,
      now: this.clock.now(),
    });

    if (!deleted) {
      throw new NotFoundError("Riwayat terjemahan tidak ditemukan.");
    }
  }
}
