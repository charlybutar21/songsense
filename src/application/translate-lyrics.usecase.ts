import {
  sanitizeReleaseYear,
  UNKNOWN_ARTIST,
  UNKNOWN_TITLE,
  type CanonicalTranslation,
  type SongLookupCandidate,
  type UserHistoryDetail,
} from "@/src/domain/entities/translation";
import type {
  ClockPort,
  IdGeneratorPort,
  LyricTranslatorPort,
  RateLimiterPort,
  SongLookupPort,
  TranslationCatalogRepository,
  UserHistoryRepository,
} from "@/src/domain/ports";
import { alignTranslatedLines } from "@/src/domain/services/line-alignment.service";
import { NormalizedLyrics } from "@/src/domain/value-objects/normalized-lyrics";

export interface TranslateLyricsCommand {
  readonly userId: string;
  readonly rawLyrics: string;
  readonly idempotencyKey?: string | null;
  readonly forceRetranslate?: boolean;
  readonly targetLang?: string;
  readonly rateLimitScope?: string;
}

export interface TranslateLyricsOutput {
  readonly item: UserHistoryDetail;
  readonly created: boolean;
}

export interface TranslateLyricsDependencies {
  readonly catalogRepo: TranslationCatalogRepository;
  readonly historyRepo: UserHistoryRepository;
  readonly translator: LyricTranslatorPort;
  readonly songLookup: SongLookupPort;
  readonly rateLimiter: RateLimiterPort;
  readonly idGenerator: IdGeneratorPort;
  readonly clock: ClockPort;
}

const DEFAULT_TARGET_LANG = "id";
const DEFAULT_SOURCE_LANG = "en";
const MAX_NEW_TRANSLATIONS_PER_HOUR = 15;
const RATE_LIMIT_WINDOW_SECONDS = 3600;

export class TranslateLyricsUseCase {
  private readonly deps: TranslateLyricsDependencies;

  constructor(deps: TranslateLyricsDependencies) {
    this.deps = deps;
  }

  public async execute(command: TranslateLyricsCommand): Promise<TranslateLyricsOutput> {
    const targetLang = command.targetLang ?? DEFAULT_TARGET_LANG;
    const idempotencyKey = sanitizeIdempotencyKey(command.idempotencyKey);

    if (idempotencyKey) {
      const existingByKey = await this.deps.historyRepo.findByIdempotencyKey(
        command.userId,
        idempotencyKey,
      );
      if (existingByKey) {
        return {
          item: { ...existingByKey, fromCache: true },
          created: false,
        };
      }
    }

    const normalized = await NormalizedLyrics.create(command.rawLyrics);
    const now = this.deps.clock.now();

    // Reuse shared canonical translation across users to conserve free-tier AI quota.
    if (!command.forceRetranslate) {
      const cachedCanonical = await this.deps.catalogRepo.findCanonicalByHash(
        normalized.lyricsHash,
        targetLang,
      );

      if (cachedCanonical) {
        const attached = await this.deps.historyRepo.attachOrTouch({
          id: this.deps.idGenerator.nextId(),
          userId: command.userId,
          translationId: cachedCanonical.id,
          idempotencyKey,
          now,
        });

        return {
          item: { ...attached, fromCache: true },
          created: false,
        };
      }
    }

    // Only charge per-client rate limit when we actually invoke the external AI provider.
    await this.deps.rateLimiter.consumeOrThrow({
      userId: command.userId,
      action: command.rateLimitScope
        ? `translate_lyrics:${command.rateLimitScope}`
        : "translate_lyrics",
      maxRequests: MAX_NEW_TRANSLATIONS_PER_HOUR,
      windowSeconds: RATE_LIMIT_WINDOW_SECONDS,
    });

    const lookupCandidates = await this.safeLookupCandidates(normalized);

    const aiResult = await this.deps.translator.translate({
      lyrics: normalized,
      targetLang,
      lookupCandidates,
    });

    const alignedLines = alignTranslatedLines(normalized.lines, aiResult.lines);

    const existingCanonical = command.forceRetranslate
      ? await this.deps.catalogRepo.findCanonicalByHash(normalized.lyricsHash, targetLang)
      : null;

    const catalogEntry: CanonicalTranslation = {
      id: this.deps.idGenerator.nextId(),
      lyricsHash: normalized.lyricsHash,
      sourceLang: DEFAULT_SOURCE_LANG,
      targetLang,
      isCanonical: existingCanonical === null,
      detectedTitle: aiResult.detectedTitle.trim() || UNKNOWN_TITLE,
      detectedArtist: aiResult.detectedArtist.trim() || UNKNOWN_ARTIST,
      detectedReleaseYear: sanitizeReleaseYear(aiResult.detectedReleaseYear),
      detectionConfidence: aiResult.detectionConfidence,
      rawLyrics: normalized.normalizedText,
      translatedLines: alignedLines,
      songMeaning: {
        summary: aiResult.songMeaning.summary.trim(),
        themes: aiResult.songMeaning.themes
          .map((theme) => theme.trim())
          .filter(Boolean)
          .slice(0, 6),
        emotionalTone: aiResult.songMeaning.emotionalTone.trim() || "Reflektif",
      },
      llmModel: aiResult.modelUsed,
      createdAt: now,
    };

    const persistedCatalog = await this.deps.catalogRepo.save(catalogEntry);

    const attached = await this.deps.historyRepo.attachOrTouch({
      id: this.deps.idGenerator.nextId(),
      userId: command.userId,
      translationId: persistedCatalog.id,
      idempotencyKey,
      now,
    });

    return {
      item: { ...attached, fromCache: false },
      created: true,
    };
  }

  private async safeLookupCandidates(
    normalized: NormalizedLyrics,
  ): Promise<readonly SongLookupCandidate[]> {
    try {
      const snippets = normalized.extractSearchSnippets(3);
      return await this.deps.songLookup.findCandidates(snippets);
    } catch {
      // Metadata lookup is best-effort; never block translation if LRCLIB times out.
      return [];
    }
  }
}

function sanitizeIdempotencyKey(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 128) return null;
  return trimmed;
}
