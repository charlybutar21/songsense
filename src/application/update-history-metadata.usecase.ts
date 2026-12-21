import { sanitizeReleaseYear, type UserHistoryDetail } from "@/src/domain/entities/translation";
import { NotFoundError, ValidationError } from "@/src/domain/errors/domain-error";
import type { ClockPort, UserHistoryRepository } from "@/src/domain/ports";

const MAX_METADATA_LENGTH = 160;

export class UpdateHistoryMetadataUseCase {
  constructor(
    private readonly historyRepo: UserHistoryRepository,
    private readonly clock: ClockPort,
  ) {}

  public async execute(params: {
    readonly userId: string;
    readonly historyId: string;
    readonly title: string;
    readonly artist: string;
    readonly releaseYear?: number | null;
  }): Promise<UserHistoryDetail> {
    const customTitle = params.title.trim();
    const customArtist = params.artist.trim();

    const fieldErrors: Record<string, string> = {};
    if (customTitle.length === 0 || customTitle.length > MAX_METADATA_LENGTH) {
      fieldErrors.title = `Judul lagu wajib diisi (1-${MAX_METADATA_LENGTH} karakter).`;
    }
    if (customArtist.length === 0 || customArtist.length > MAX_METADATA_LENGTH) {
      fieldErrors.artist = `Nama penyanyi wajib diisi (1-${MAX_METADATA_LENGTH} karakter).`;
    }

    let customReleaseYear: number | null = null;
    if (params.releaseYear !== undefined && params.releaseYear !== null) {
      const sanitized = sanitizeReleaseYear(params.releaseYear);
      if (sanitized === null) {
        fieldErrors.releaseYear = "Tahun rilis harus berupa 4 digit angka yang valid (1900 ke atas).";
      } else {
        customReleaseYear = sanitized;
      }
    }

    if (Object.keys(fieldErrors).length > 0) {
      throw new ValidationError("Data judul, penyanyi, atau tahun rilis tidak valid.", fieldErrors);
    }

    const updated = await this.historyRepo.updateMetadataForUser({
      historyId: params.historyId,
      userId: params.userId,
      customTitle,
      customArtist,
      customReleaseYear,
      now: this.clock.now(),
    });

    if (!updated) {
      throw new NotFoundError("Riwayat terjemahan tidak ditemukan.");
    }

    return updated;
  }
}
