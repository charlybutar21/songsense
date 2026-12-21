import { and, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { z } from "zod";
import type {
  CanonicalTranslation,
  DetectionConfidence,
  SongMeaning,
  TranslatedLyricLine,
} from "@/src/domain/entities/translation";
import type { TranslationCatalogRepository } from "@/src/domain/ports";
import { dbSchema, translationCatalog } from "@/src/infrastructure/db/schema";

const translatedLineSchema = z.object({
  lineNo: z.number().int().positive(),
  kind: z.enum(["lyric", "section", "empty"]),
  original: z.string(),
  translation: z.string().nullable(),
});

const translatedLinesSchema = z.array(translatedLineSchema);

const songMeaningSchema = z.object({
  summary: z.string(),
  themes: z.array(z.string()),
  emotionalTone: z.string(),
});

export function parseTranslatedLinesJson(rawJson: string): readonly TranslatedLyricLine[] {
  return translatedLinesSchema.parse(JSON.parse(rawJson));
}

export function parseSongMeaningJson(rawJson: string): SongMeaning {
  return songMeaningSchema.parse(JSON.parse(rawJson));
}

export function parseConfidence(raw: string): DetectionConfidence {
  if (raw === "high" || raw === "medium" || raw === "low") return raw;
  return "low";
}

export class D1TranslationCatalogRepository implements TranslationCatalogRepository {
  constructor(private readonly db: DrizzleD1Database<typeof dbSchema>) {}

  public async findCanonicalByHash(
    lyricsHash: string,
    targetLang: string,
  ): Promise<CanonicalTranslation | null> {
    const rows = await this.db
      .select()
      .from(translationCatalog)
      .where(
        and(
          eq(translationCatalog.lyricsHash, lyricsHash),
          eq(translationCatalog.targetLang, targetLang),
          eq(translationCatalog.isCanonical, true),
        ),
      )
      .limit(1);

    const row = rows[0];
    return row ? mapCatalogRow(row) : null;
  }

  public async save(translation: CanonicalTranslation): Promise<CanonicalTranslation> {
    try {
      await this.db.insert(translationCatalog).values({
        id: translation.id,
        lyricsHash: translation.lyricsHash,
        sourceLang: translation.sourceLang,
        targetLang: translation.targetLang,
        isCanonical: translation.isCanonical,
        detectedTitle: translation.detectedTitle,
        detectedArtist: translation.detectedArtist,
        detectedReleaseYear: translation.detectedReleaseYear,
        detectionConfidence: translation.detectionConfidence,
        rawLyrics: translation.rawLyrics,
        translatedLinesJson: JSON.stringify(translation.translatedLines),
        songMeaningJson: JSON.stringify(translation.songMeaning),
        llmModel: translation.llmModel,
        createdAt: translation.createdAt,
      });

      return translation;
    } catch (error) {
      // Handle race condition where another concurrent request inserted the same canonical hash.
      if (translation.isCanonical && isUniqueConstraintError(error)) {
        const existing = await this.findCanonicalByHash(
          translation.lyricsHash,
          translation.targetLang,
        );
        if (existing) {
          return existing;
        }
      }
      throw error;
    }
  }
}

function mapCatalogRow(row: typeof translationCatalog.$inferSelect): CanonicalTranslation {
  return {
    id: row.id,
    lyricsHash: row.lyricsHash,
    sourceLang: row.sourceLang,
    targetLang: row.targetLang,
    isCanonical: row.isCanonical,
    detectedTitle: row.detectedTitle,
    detectedArtist: row.detectedArtist,
    detectedReleaseYear: row.detectedReleaseYear ?? null,
    detectionConfidence: parseConfidence(row.detectionConfidence),
    rawLyrics: row.rawLyrics,
    translatedLines: parseTranslatedLinesJson(row.translatedLinesJson),
    songMeaning: parseSongMeaningJson(row.songMeaningJson),
    llmModel: row.llmModel,
    createdAt: row.createdAt,
  };
}

function isUniqueConstraintError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /UNIQUE constraint failed/i.test(message);
}
