import type { HistoryListPage, UserHistoryRepository } from "@/src/domain/ports";

export interface ListUserHistoryQuery {
  readonly userId: string;
  readonly query?: string;
  readonly cursor?: string;
  readonly limit?: number;
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

export class ListUserHistoryUseCase {
  constructor(private readonly historyRepo: UserHistoryRepository) {}

  public async execute(input: ListUserHistoryQuery): Promise<HistoryListPage> {
    const normalizedQuery = input.query?.trim();
    const clampedLimit = Math.min(Math.max(input.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);

    return this.historyRepo.listByUser({
      userId: input.userId,
      query: normalizedQuery && normalizedQuery.length > 0 ? normalizedQuery : undefined,
      cursor: input.cursor?.trim() || undefined,
      limit: clampedLimit,
    });
  }
}
