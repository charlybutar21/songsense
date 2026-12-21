import type { UserHistoryDetail } from "@/src/domain/entities/translation";
import { NotFoundError } from "@/src/domain/errors/domain-error";
import type { UserHistoryRepository } from "@/src/domain/ports";

export class GetUserHistoryItemUseCase {
  constructor(private readonly historyRepo: UserHistoryRepository) {}

  public async execute(params: {
    readonly userId: string;
    readonly historyId: string;
  }): Promise<UserHistoryDetail> {
    const item = await this.historyRepo.findByIdForUser(params.historyId, params.userId);
    if (!item) {
      throw new NotFoundError("Riwayat terjemahan tidak ditemukan.");
    }
    return item;
  }
}
