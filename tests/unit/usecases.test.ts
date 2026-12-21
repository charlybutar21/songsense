import { describe, expect, it, vi } from "vitest";
import { DeleteHistoryItemUseCase } from "@/src/application/delete-history-item.usecase";
import { GetUserHistoryItemUseCase } from "@/src/application/get-user-history-item.usecase";
import { TranslateLyricsUseCase } from "@/src/application/translate-lyrics.usecase";
import { UpdateHistoryMetadataUseCase } from "@/src/application/update-history-metadata.usecase";
import type { CanonicalTranslation, UserHistoryDetail } from "@/src/domain/entities/translation";
import { NotFoundError, RateLimitError, ValidationError } from "@/src/domain/errors/domain-error";
import type {
  AttachUserHistoryInput,
  HistoryListPage,
  LyricTranslatorPort,
  RateLimiterPort,
  SongLookupPort,
  TranslationCatalogRepository,
  UserHistoryRepository,
} from "@/src/domain/ports";

function createInMemoryRepos() {
  const catalog = new Map<string, CanonicalTranslation>();
  const histories = new Map<
    string,
    {
      id: string;
      userId: string;
      translationId: string;
      idempotencyKey: string | null;
      customTitle: string | null;
      customArtist: string | null;
      customReleaseYear: number | null;
      createdAt: Date;
      updatedAt: Date;
      deletedAt: Date | null;
    }
  >();

  const toDetail = (hId: string): UserHistoryDetail => {
    const h = histories.get(hId)!;
    const c = catalog.get(h.translationId)!;
    const isCustomized = Boolean(
      h.customTitle || h.customArtist || h.customReleaseYear !== null,
    );
    return {
      id: h.id,
      translationId: c.id,
      title: h.customTitle ?? c.detectedTitle,
      artist: h.customArtist ?? c.detectedArtist,
      releaseYear: h.customReleaseYear ?? c.detectedReleaseYear,
      detectedTitle: c.detectedTitle,
      detectedArtist: c.detectedArtist,
      detectedReleaseYear: c.detectedReleaseYear,
      customTitle: h.customTitle,
      customArtist: h.customArtist,
      customReleaseYear: h.customReleaseYear,
      confidence: isCustomized ? "manual" : c.detectionConfidence,
      isCustomized,
      emotionalTone: c.songMeaning.emotionalTone,
      lineCount: c.translatedLines.filter((l) => l.kind === "lyric").length,
      translatedLines: c.translatedLines,
      songMeaning: c.songMeaning,
      sourceLang: c.sourceLang,
      targetLang: c.targetLang,
      llmModel: c.llmModel,
      fromCache: false,
      createdAt: h.createdAt,
      updatedAt: h.updatedAt,
    };
  };

  const catalogRepo: TranslationCatalogRepository = {
    async findCanonicalByHash(lyricsHash, targetLang) {
      for (const entry of catalog.values()) {
        if (entry.lyricsHash === lyricsHash && entry.targetLang === targetLang && entry.isCanonical) {
          return entry;
        }
      }
      return null;
    },
    async save(translation) {
      catalog.set(translation.id, translation);
      return translation;
    },
  };

  const historyRepo: UserHistoryRepository = {
    async findByIdempotencyKey(userId, key) {
      for (const h of histories.values()) {
        if (h.userId === userId && h.idempotencyKey === key && !h.deletedAt) {
          return toDetail(h.id);
        }
      }
      return null;
    },
    async findActiveByUserAndTranslation(userId, translationId) {
      for (const h of histories.values()) {
        if (h.userId === userId && h.translationId === translationId && !h.deletedAt) {
          return toDetail(h.id);
        }
      }
      return null;
    },
    async attachOrTouch(input: AttachUserHistoryInput) {
      for (const h of histories.values()) {
        if (h.userId === input.userId && h.translationId === input.translationId && !h.deletedAt) {
          h.updatedAt = input.now;
          return toDetail(h.id);
        }
      }
      histories.set(input.id, {
        id: input.id,
        userId: input.userId,
        translationId: input.translationId,
        idempotencyKey: input.idempotencyKey,
        customTitle: null,
        customArtist: null,
        customReleaseYear: null,
        createdAt: input.now,
        updatedAt: input.now,
        deletedAt: null,
      });
      return toDetail(input.id);
    },
    async listByUser(): Promise<HistoryListPage> {
      return { items: [], nextCursor: null, totalCount: 0 };
    },
    async findByIdForUser(historyId, userId) {
      const h = histories.get(historyId);
      if (!h || h.userId !== userId || h.deletedAt) return null;
      return toDetail(h.id);
    },
    async updateMetadataForUser({ historyId, userId, customTitle, customArtist, customReleaseYear, now }) {
      const h = histories.get(historyId);
      if (!h || h.userId !== userId || h.deletedAt) return null;
      h.customTitle = customTitle;
      h.customArtist = customArtist;
      h.customReleaseYear = customReleaseYear;
      h.updatedAt = now;
      return toDetail(h.id);
    },
    async softDeleteForUser({ historyId, userId, now }) {
      const h = histories.get(historyId);
      if (!h || h.userId !== userId || h.deletedAt) return false;
      h.deletedAt = now;
      return true;
    },
  };

  return { catalogRepo, historyRepo };
}

describe("Multi-user lyric translation & history use cases", () => {
  it("deduplicates across users via shared catalog so Gemini is called only once", async () => {
    const { catalogRepo, historyRepo } = createInMemoryRepos();
    let idSeq = 1;
    const translator: LyricTranslatorPort = {
      translate: vi.fn().mockResolvedValue({
        detectedTitle: "Yellow",
        detectedArtist: "Coldplay",
        detectedReleaseYear: 2000,
        detectionConfidence: "high",
        lines: [
          { lineNo: 1, translation: "Lihatlah bintang-bintang" },
          { lineNo: 2, translation: "Lihat bagaimana mereka bersinar untukmu" },
        ],
        songMeaning: {
          summary: "Ungkapan kekaguman dan cinta yang tulus.",
          themes: ["Cinta", "Kekaguman"],
          emotionalTone: "Hangat",
        },
        modelUsed: "gemini-2.5-flash",
      }),
    };
    const songLookup: SongLookupPort = {
      findCandidates: vi.fn().mockRejectedValue(new Error("LRCLIB timeout")),
    };
    const rateLimiter: RateLimiterPort = {
      consumeOrThrow: vi.fn().mockResolvedValue(undefined),
    };

    const useCase = new TranslateLyricsUseCase({
      catalogRepo,
      historyRepo,
      translator,
      songLookup,
      rateLimiter,
      idGenerator: { nextId: () => `id-${idSeq++}` },
      clock: { now: () => new Date("2026-12-21T04:00:00.000Z") },
    });

    const rawLyrics = "Look at the stars\nLook how they shine for you";

    // User A translates first -> calls AI once (LRCLIB failure is fail-open)
    const userAResult = await useCase.execute({
      userId: "user-a",
      rawLyrics,
      idempotencyKey: "req-a-1",
    });

    expect(userAResult.created).toBe(true);
    expect(userAResult.item.fromCache).toBe(false);
    expect(userAResult.item.title).toBe("Yellow");
    expect(translator.translate).toHaveBeenCalledTimes(1);

    // User B pastes identical lyrics -> served from shared catalog with 0 additional AI calls!
    const userBResult = await useCase.execute({
      userId: "user-b",
      rawLyrics: "  LOOK AT THE STARS\r\nlook how they shine for you ",
      idempotencyKey: "req-b-1",
    });

    expect(userBResult.created).toBe(false);
    expect(userBResult.item.fromCache).toBe(true);
    expect(userBResult.item.id).not.toBe(userAResult.item.id);
    expect(translator.translate).toHaveBeenCalledTimes(1);
    expect(rateLimiter.consumeOrThrow).toHaveBeenCalledTimes(1);

    // Anti-IDOR: User A cannot view, edit, or delete User B's history
    const getUseCase = new GetUserHistoryItemUseCase(historyRepo);
    const updateUseCase = new UpdateHistoryMetadataUseCase(historyRepo, {
      now: () => new Date("2026-12-21T04:05:00.000Z"),
    });
    const deleteUseCase = new DeleteHistoryItemUseCase(historyRepo, {
      now: () => new Date("2026-12-21T04:06:00.000Z"),
    });

    await expect(
      getUseCase.execute({ userId: "user-a", historyId: userBResult.item.id }),
    ).rejects.toThrow(NotFoundError);

    await expect(
      updateUseCase.execute({
        userId: "user-a",
        historyId: userBResult.item.id,
        title: "Hacked",
        artist: "Attacker",
      }),
    ).rejects.toThrow(NotFoundError);

    await expect(
      deleteUseCase.execute({ userId: "user-a", historyId: userBResult.item.id }),
    ).rejects.toThrow(NotFoundError);

    // User A edits their own title -> User B still sees original canonical title!
    const updatedA = await updateUseCase.execute({
      userId: "user-a",
      historyId: userAResult.item.id,
      title: "Yellow (Acoustic)",
      artist: "Coldplay",
    });
    expect(updatedA.title).toBe("Yellow (Acoustic)");
    expect(updatedA.confidence).toBe("manual");

    const fetchedB = await getUseCase.execute({
      userId: "user-b",
      historyId: userBResult.item.id,
    });
    expect(fetchedB.title).toBe("Yellow");
  });

  it("enforces rate limit on new AI translations and validates metadata edits", async () => {
    const { catalogRepo, historyRepo } = createInMemoryRepos();
    const useCase = new TranslateLyricsUseCase({
      catalogRepo,
      historyRepo,
      translator: { translate: vi.fn() },
      songLookup: { findCandidates: vi.fn().mockResolvedValue([]) },
      rateLimiter: {
        consumeOrThrow: vi.fn().mockRejectedValue(new RateLimitError("Terlalu banyak permintaan", 45)),
      },
      idGenerator: { nextId: () => "id-1" },
      clock: { now: () => new Date() },
    });

    await expect(
      useCase.execute({
        userId: "user-a",
        rawLyrics: "Brand new verse line one\nBrand new verse line two",
      }),
    ).rejects.toThrow(RateLimitError);

    const updateUseCase = new UpdateHistoryMetadataUseCase(historyRepo, { now: () => new Date() });
    await expect(
      updateUseCase.execute({ userId: "user-a", historyId: "id-1", title: "  ", artist: "" }),
    ).rejects.toThrow(ValidationError);
  });
});
