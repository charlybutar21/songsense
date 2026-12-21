import { and, asc, desc, eq, isNull, lt, or, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import {
  LEGACY_UNKNOWN_ARTIST,
  UNKNOWN_ARTIST,
  type EffectiveConfidence,
  type UserHistoryDetail,
  type UserHistorySummary,
} from "@/src/domain/entities/translation";
import type {
  AttachUserHistoryInput,
  HistoryListPage,
  UserHistoryRepository,
} from "@/src/domain/ports";
import {
  parseHistorySort,
  type HistorySortOption,
} from "@/src/domain/services/history-organizer.service";
import {
  parseConfidence,
  parseSongMeaningJson,
  parseTranslatedLinesJson,
} from "@/src/infrastructure/db/d1-catalog.repo";
import { dbSchema, translationCatalog, userHistories } from "@/src/infrastructure/db/schema";

interface JoinedHistoryRow {
  readonly history: typeof userHistories.$inferSelect;
  readonly catalog: typeof translationCatalog.$inferSelect;
}

export class D1UserHistoryRepository implements UserHistoryRepository {
  constructor(private readonly db: DrizzleD1Database<typeof dbSchema>) {}

  public async findByIdempotencyKey(
    userId: string,
    idempotencyKey: string,
  ): Promise<UserHistoryDetail | null> {
    const rows = await this.db
      .select({ history: userHistories, catalog: translationCatalog })
      .from(userHistories)
      .innerJoin(translationCatalog, eq(userHistories.translationId, translationCatalog.id))
      .where(
        and(
          eq(userHistories.userId, userId),
          eq(userHistories.idempotencyKey, idempotencyKey),
          isNull(userHistories.deletedAt),
        ),
      )
      .limit(1);

    const row = rows[0];
    return row ? mapJoinedToDetail(row, true) : null;
  }

  public async findActiveByUserAndTranslation(
    userId: string,
    translationId: string,
  ): Promise<UserHistoryDetail | null> {
    const rows = await this.db
      .select({ history: userHistories, catalog: translationCatalog })
      .from(userHistories)
      .innerJoin(translationCatalog, eq(userHistories.translationId, translationCatalog.id))
      .where(
        and(
          eq(userHistories.userId, userId),
          eq(userHistories.translationId, translationId),
          isNull(userHistories.deletedAt),
        ),
      )
      .limit(1);

    const row = rows[0];
    return row ? mapJoinedToDetail(row, false) : null;
  }

  public async attachOrTouch(input: AttachUserHistoryInput): Promise<UserHistoryDetail> {
    const existing = await this.findActiveByUserAndTranslation(input.userId, input.translationId);
    if (existing) {
      await this.db
        .update(userHistories)
        .set({ updatedAt: input.now })
        .where(and(eq(userHistories.id, existing.id), eq(userHistories.userId, input.userId)));

      return { ...existing, updatedAt: input.now };
    }

    await this.db.insert(userHistories).values({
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

    const created = await this.findByIdForUser(input.id, input.userId);
    if (!created) {
      throw new Error("Gagal memuat riwayat terjemahan setelah penyimpanan.");
    }
    return created;
  }

  public async listByUser(params: {
    readonly userId: string;
    readonly query?: string;
    readonly cursor?: string;
    readonly limit: number;
    readonly sort?: HistorySortOption;
  }): Promise<HistoryListPage> {
    const sortBy = parseHistorySort(params.sort);
    const baseConditions = [
      eq(userHistories.userId, params.userId),
      isNull(userHistories.deletedAt),
    ];

    if (params.query) {
      const pattern = `%${params.query.toLowerCase()}%`;
      const searchCond = or(
        sql`lower(coalesce(${userHistories.customTitle}, ${translationCatalog.detectedTitle})) like ${pattern}`,
        sql`lower(coalesce(${userHistories.customArtist}, ${translationCatalog.detectedArtist})) like ${pattern}`,
        sql`lower(${translationCatalog.rawLyrics}) like ${pattern}`,
      );
      if (searchCond) {
        baseConditions.push(searchCond);
      }
    }

    let offset = 0;
    const pageConditions = [...baseConditions];
    if (params.cursor) {
      if (params.cursor.startsWith("offset:")) {
        const parsedOffset = Number.parseInt(params.cursor.slice("offset:".length), 10);
        if (Number.isFinite(parsedOffset) && parsedOffset > 0) {
          offset = parsedOffset;
        }
      } else if (sortBy === "recent") {
        // Legacy timestamp cursor compatibility
        const cursorMs = Number.parseInt(params.cursor, 10);
        if (Number.isFinite(cursorMs) && cursorMs > 0) {
          pageConditions.push(lt(userHistories.updatedAt, new Date(cursorMs)));
        }
      }
    }

    const effectiveArtistExpr = sql`lower(trim(coalesce(${userHistories.customArtist}, ${translationCatalog.detectedArtist})))`;
    const effectiveTitleExpr = sql`lower(trim(coalesce(${userHistories.customTitle}, ${translationCatalog.detectedTitle})))`;
    const effectiveYearExpr = sql`coalesce(${userHistories.customReleaseYear}, ${translationCatalog.detectedReleaseYear})`;
    const unknownArtistRankExpr = sql`case when trim(coalesce(${userHistories.customArtist}, ${translationCatalog.detectedArtist})) = '' or lower(trim(coalesce(${userHistories.customArtist}, ${translationCatalog.detectedArtist}))) in (${UNKNOWN_ARTIST.toLowerCase()}, ${LEGACY_UNKNOWN_ARTIST.toLowerCase()}) then 1 else 0 end`;

    const orderClauses =
      sortBy === "artist_asc"
        ? [
            asc(unknownArtistRankExpr),
            asc(effectiveArtistExpr),
            asc(effectiveTitleExpr),
            desc(userHistories.updatedAt),
          ]
        : sortBy === "title_asc"
          ? [asc(effectiveTitleExpr), asc(effectiveArtistExpr), desc(userHistories.updatedAt)]
          : sortBy === "year_desc"
            ? [
                sql`case when ${effectiveYearExpr} is null then 1 else 0 end asc`,
                desc(effectiveYearExpr),
                asc(effectiveTitleExpr),
                desc(userHistories.updatedAt),
              ]
            : [desc(userHistories.updatedAt), desc(userHistories.id)];

    const [countRows, rows] = await Promise.all([
      this.db
        .select({ count: sql<number>`count(*)` })
        .from(userHistories)
        .innerJoin(translationCatalog, eq(userHistories.translationId, translationCatalog.id))
        .where(and(...baseConditions)),
      this.db
        .select({
          id: userHistories.id,
          translationId: userHistories.translationId,
          customTitle: userHistories.customTitle,
          customArtist: userHistories.customArtist,
          customReleaseYear: userHistories.customReleaseYear,
          detectedTitle: translationCatalog.detectedTitle,
          detectedArtist: translationCatalog.detectedArtist,
          detectedReleaseYear: translationCatalog.detectedReleaseYear,
          detectionConfidence: translationCatalog.detectionConfidence,
          songMeaningJson: translationCatalog.songMeaningJson,
          translatedLinesJson: translationCatalog.translatedLinesJson,
          createdAt: userHistories.createdAt,
          updatedAt: userHistories.updatedAt,
        })
        .from(userHistories)
        .innerJoin(translationCatalog, eq(userHistories.translationId, translationCatalog.id))
        .where(and(...pageConditions))
        .orderBy(...orderClauses)
        .limit(params.limit + 1)
        .offset(offset),
    ]);

    const totalCount = Number(countRows[0]?.count ?? 0);
    const hasMore = rows.length > params.limit;
    const sliced = hasMore ? rows.slice(0, params.limit) : rows;

    const items: UserHistorySummary[] = sliced.map((row) => {
      const isCustomized = Boolean(
        row.customTitle || row.customArtist || row.customReleaseYear !== null,
      );
      const meaning = parseSongMeaningJson(row.songMeaningJson);
      const lines = parseTranslatedLinesJson(row.translatedLinesJson);
      const confidence: EffectiveConfidence = isCustomized
        ? "manual"
        : parseConfidence(row.detectionConfidence);

      return {
        id: row.id,
        translationId: row.translationId,
        title: row.customTitle ?? row.detectedTitle,
        artist: row.customArtist ?? row.detectedArtist,
        releaseYear: row.customReleaseYear ?? row.detectedReleaseYear ?? null,
        confidence,
        isCustomized,
        emotionalTone: meaning.emotionalTone,
        lineCount: lines.filter((line) => line.kind === "lyric").length,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      };
    });

    const nextCursor = hasMore ? `offset:${offset + sliced.length}` : null;

    return { items, nextCursor, totalCount };
  }

  public async findByIdForUser(
    historyId: string,
    userId: string,
  ): Promise<UserHistoryDetail | null> {
    const rows = await this.db
      .select({ history: userHistories, catalog: translationCatalog })
      .from(userHistories)
      .innerJoin(translationCatalog, eq(userHistories.translationId, translationCatalog.id))
      .where(
        and(
          eq(userHistories.id, historyId),
          eq(userHistories.userId, userId),
          isNull(userHistories.deletedAt),
        ),
      )
      .limit(1);

    const row = rows[0];
    return row ? mapJoinedToDetail(row, true) : null;
  }

  public async updateMetadataForUser(params: {
    readonly historyId: string;
    readonly userId: string;
    readonly customTitle: string;
    readonly customArtist: string;
    readonly customReleaseYear: number | null;
    readonly now: Date;
  }): Promise<UserHistoryDetail | null> {
    const existing = await this.findByIdForUser(params.historyId, params.userId);
    if (!existing) return null;

    await this.db
      .update(userHistories)
      .set({
        customTitle: params.customTitle,
        customArtist: params.customArtist,
        customReleaseYear: params.customReleaseYear,
        updatedAt: params.now,
      })
      .where(
        and(
          eq(userHistories.id, params.historyId),
          eq(userHistories.userId, params.userId),
          isNull(userHistories.deletedAt),
        ),
      );

    return this.findByIdForUser(params.historyId, params.userId);
  }

  public async softDeleteForUser(params: {
    readonly historyId: string;
    readonly userId: string;
    readonly now: Date;
  }): Promise<boolean> {
    const existing = await this.findByIdForUser(params.historyId, params.userId);
    if (!existing) return false;

    await this.db
      .update(userHistories)
      .set({
        deletedAt: params.now,
        updatedAt: params.now,
      })
      .where(
        and(
          eq(userHistories.id, params.historyId),
          eq(userHistories.userId, params.userId),
          isNull(userHistories.deletedAt),
        ),
      );

    return true;
  }
}

function mapJoinedToDetail(row: JoinedHistoryRow, fromCache: boolean): UserHistoryDetail {
  const translatedLines = parseTranslatedLinesJson(row.catalog.translatedLinesJson);
  const songMeaning = parseSongMeaningJson(row.catalog.songMeaningJson);
  const isCustomized = Boolean(
    row.history.customTitle ||
      row.history.customArtist ||
      row.history.customReleaseYear !== null,
  );
  const confidence: EffectiveConfidence = isCustomized
    ? "manual"
    : parseConfidence(row.catalog.detectionConfidence);

  return {
    id: row.history.id,
    translationId: row.catalog.id,
    title: row.history.customTitle ?? row.catalog.detectedTitle,
    artist: row.history.customArtist ?? row.catalog.detectedArtist,
    releaseYear: row.history.customReleaseYear ?? row.catalog.detectedReleaseYear ?? null,
    detectedTitle: row.catalog.detectedTitle,
    detectedArtist: row.catalog.detectedArtist,
    detectedReleaseYear: row.catalog.detectedReleaseYear ?? null,
    customTitle: row.history.customTitle,
    customArtist: row.history.customArtist,
    customReleaseYear: row.history.customReleaseYear ?? null,
    confidence,
    isCustomized,
    emotionalTone: songMeaning.emotionalTone,
    lineCount: translatedLines.filter((line) => line.kind === "lyric").length,
    translatedLines,
    songMeaning,
    sourceLang: row.catalog.sourceLang,
    targetLang: row.catalog.targetLang,
    llmModel: row.catalog.llmModel,
    fromCache,
    createdAt: row.history.createdAt,
    updatedAt: row.history.updatedAt,
  };
}
