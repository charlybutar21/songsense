import { and, asc, desc, eq, isNull, lt, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import {
  parseAudioSource,
  parseDirectionMode,
  parseSourceLang,
  parseTargetLang,
  type MeetingContextTurn,
  type MeetingDirectionMode,
  type MeetingSegment,
  type MeetingSessionDetail,
  type MeetingSessionSummary,
  type MeetingSourceLang,
  type MeetingSummary,
  type MeetingTargetLang,
} from "@/src/domain/entities/meeting";
import type {
  AppendMeetingSegmentRecord,
  CreateMeetingSessionRecord,
  MeetingSessionListPage,
  MeetingSessionRepository,
} from "@/src/domain/ports";
import { dbSchema, meetingSegments, meetingSessions } from "@/src/infrastructure/db/schema";

export class D1MeetingSessionRepository implements MeetingSessionRepository {
  constructor(private readonly db: DrizzleD1Database<typeof dbSchema>) {}

  public async createSession(input: CreateMeetingSessionRecord): Promise<MeetingSessionDetail> {
    await this.db.insert(meetingSessions).values({
      id: input.id,
      userId: input.userId,
      title: input.title,
      sourceLang: input.sourceLang,
      targetLang: input.targetLang,
      directionMode: input.directionMode,
      summaryJson: null,
      segmentCount: 0,
      createdAt: input.now,
      updatedAt: input.now,
      deletedAt: null,
    });

    return {
      id: input.id,
      title: input.title,
      sourceLang: input.sourceLang,
      targetLang: input.targetLang,
      directionMode: input.directionMode,
      segmentCount: 0,
      hasSummary: false,
      summary: null,
      segments: [],
      createdAt: input.now,
      updatedAt: input.now,
    };
  }

  public async listByUser(params: {
    readonly userId: string;
    readonly query?: string;
    readonly cursor?: string;
    readonly limit: number;
  }): Promise<MeetingSessionListPage> {
    const conditions = [
      eq(meetingSessions.userId, params.userId),
      isNull(meetingSessions.deletedAt),
    ];

    if (params.cursor) {
      const cursorMs = Number.parseInt(params.cursor, 10);
      if (Number.isFinite(cursorMs) && cursorMs > 0) {
        conditions.push(lt(meetingSessions.updatedAt, new Date(cursorMs)));
      }
    }

    if (params.query) {
      const pattern = `%${params.query.toLowerCase()}%`;
      conditions.push(sql`lower(${meetingSessions.title}) like ${pattern}`);
    }

    const rows = await this.db
      .select()
      .from(meetingSessions)
      .where(and(...conditions))
      .orderBy(desc(meetingSessions.updatedAt))
      .limit(params.limit + 1);

    const hasMore = rows.length > params.limit;
    const sliced = hasMore ? rows.slice(0, params.limit) : rows;

    const items: MeetingSessionSummary[] = sliced.map(mapSessionSummary);
    const lastItem = sliced[sliced.length - 1];
    const nextCursor = hasMore && lastItem ? String(lastItem.updatedAt.getTime()) : null;

    return { items, nextCursor };
  }

  public async findSummaryByIdForUser(
    sessionId: string,
    userId: string,
  ): Promise<MeetingSessionSummary | null> {
    const sessionRows = await this.db
      .select()
      .from(meetingSessions)
      .where(
        and(
          eq(meetingSessions.id, sessionId),
          eq(meetingSessions.userId, userId),
          isNull(meetingSessions.deletedAt),
        ),
      )
      .limit(1);

    const sessionRow = sessionRows[0];
    return sessionRow ? mapSessionSummary(sessionRow) : null;
  }

  public async findByIdForUser(
    sessionId: string,
    userId: string,
  ): Promise<MeetingSessionDetail | null> {
    const sessionRows = await this.db
      .select()
      .from(meetingSessions)
      .where(
        and(
          eq(meetingSessions.id, sessionId),
          eq(meetingSessions.userId, userId),
          isNull(meetingSessions.deletedAt),
        ),
      )
      .limit(1);

    const sessionRow = sessionRows[0];
    if (!sessionRow) return null;

    const segmentRows = await this.db
      .select()
      .from(meetingSegments)
      .where(and(eq(meetingSegments.sessionId, sessionId), eq(meetingSegments.userId, userId)))
      .orderBy(asc(meetingSegments.sequenceNo));

    return {
      ...mapSessionSummary(sessionRow),
      summary: parseMeetingSummaryJson(sessionRow.summaryJson),
      segments: segmentRows.map(mapSegmentRow),
    };
  }

  public async findSegmentByIdempotencyKey(
    userId: string,
    idempotencyKey: string,
  ): Promise<MeetingSegment | null> {
    const rows = await this.db
      .select()
      .from(meetingSegments)
      .where(
        and(
          eq(meetingSegments.userId, userId),
          eq(meetingSegments.idempotencyKey, idempotencyKey),
        ),
      )
      .limit(1);

    const row = rows[0];
    return row ? mapSegmentRow(row) : null;
  }

  public async listRecentContextSegments(
    sessionId: string,
    userId: string,
    limit: number,
  ): Promise<readonly MeetingContextTurn[]> {
    const rows = await this.db
      .select({
        detectedLang: meetingSegments.detectedLang,
        originalText: meetingSegments.originalText,
        translatedText: meetingSegments.translatedText,
      })
      .from(meetingSegments)
      .where(and(eq(meetingSegments.sessionId, sessionId), eq(meetingSegments.userId, userId)))
      .orderBy(desc(meetingSegments.sequenceNo))
      .limit(limit);

    return rows.reverse();
  }

  public async appendSegment(input: AppendMeetingSegmentRecord): Promise<MeetingSegment> {
    const latestRows = await this.db
      .select({ sequenceNo: meetingSegments.sequenceNo })
      .from(meetingSegments)
      .where(
        and(eq(meetingSegments.sessionId, input.sessionId), eq(meetingSegments.userId, input.userId)),
      )
      .orderBy(desc(meetingSegments.sequenceNo))
      .limit(1);

    const nextSeq = (latestRows[0]?.sequenceNo ?? 0) + 1;

    await this.db.insert(meetingSegments).values({
      id: input.id,
      sessionId: input.sessionId,
      userId: input.userId,
      sequenceNo: nextSeq,
      idempotencyKey: input.idempotencyKey,
      detectedLang: input.detectedLang,
      originalText: input.originalText,
      romanization: input.romanization,
      translatedText: input.translatedText,
      audioSource: input.audioSource,
      durationMs: input.durationMs,
      llmModel: input.llmModel,
      createdAt: input.now,
    });

    await this.db
      .update(meetingSessions)
      .set({
        segmentCount: nextSeq,
        updatedAt: input.now,
      })
      .where(
        and(
          eq(meetingSessions.id, input.sessionId),
          eq(meetingSessions.userId, input.userId),
          isNull(meetingSessions.deletedAt),
        ),
      );

    return {
      id: input.id,
      sessionId: input.sessionId,
      sequenceNo: nextSeq,
      detectedLang: input.detectedLang,
      originalText: input.originalText,
      romanization: input.romanization,
      translatedText: input.translatedText,
      audioSource: input.audioSource,
      durationMs: input.durationMs,
      llmModel: input.llmModel,
      createdAt: input.now,
    };
  }

  public async updateSessionForUser(params: {
    readonly sessionId: string;
    readonly userId: string;
    readonly title?: string;
    readonly sourceLang?: MeetingSourceLang;
    readonly targetLang?: MeetingTargetLang;
    readonly directionMode?: MeetingDirectionMode;
    readonly now: Date;
  }): Promise<MeetingSessionDetail | null> {
    const existing = await this.findByIdForUser(params.sessionId, params.userId);
    if (!existing) return null;

    await this.db
      .update(meetingSessions)
      .set({
        title: params.title ?? existing.title,
        sourceLang: params.sourceLang ?? existing.sourceLang,
        targetLang: params.targetLang ?? existing.targetLang,
        directionMode: params.directionMode ?? existing.directionMode,
        updatedAt: params.now,
      })
      .where(
        and(
          eq(meetingSessions.id, params.sessionId),
          eq(meetingSessions.userId, params.userId),
          isNull(meetingSessions.deletedAt),
        ),
      );

    return this.findByIdForUser(params.sessionId, params.userId);
  }

  public async saveSummaryForUser(params: {
    readonly sessionId: string;
    readonly userId: string;
    readonly summary: MeetingSummary;
    readonly now: Date;
  }): Promise<MeetingSessionDetail | null> {
    const existing = await this.findByIdForUser(params.sessionId, params.userId);
    if (!existing) return null;

    await this.db
      .update(meetingSessions)
      .set({
        summaryJson: JSON.stringify(params.summary),
        updatedAt: params.now,
      })
      .where(
        and(
          eq(meetingSessions.id, params.sessionId),
          eq(meetingSessions.userId, params.userId),
          isNull(meetingSessions.deletedAt),
        ),
      );

    return this.findByIdForUser(params.sessionId, params.userId);
  }

  public async softDeleteForUser(params: {
    readonly sessionId: string;
    readonly userId: string;
    readonly now: Date;
  }): Promise<boolean> {
    const existing = await this.findByIdForUser(params.sessionId, params.userId);
    if (!existing) return false;

    await this.db
      .update(meetingSessions)
      .set({
        deletedAt: params.now,
        updatedAt: params.now,
      })
      .where(
        and(
          eq(meetingSessions.id, params.sessionId),
          eq(meetingSessions.userId, params.userId),
          isNull(meetingSessions.deletedAt),
        ),
      );

    return true;
  }
}

function mapSessionSummary(row: typeof meetingSessions.$inferSelect): MeetingSessionSummary {
  return {
    id: row.id,
    title: row.title,
    sourceLang: parseSourceLang(row.sourceLang),
    targetLang: parseTargetLang(row.targetLang),
    directionMode: parseDirectionMode(row.directionMode),
    segmentCount: row.segmentCount,
    hasSummary: Boolean(row.summaryJson),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapSegmentRow(row: typeof meetingSegments.$inferSelect): MeetingSegment {
  return {
    id: row.id,
    sessionId: row.sessionId,
    sequenceNo: row.sequenceNo,
    detectedLang: row.detectedLang,
    originalText: row.originalText,
    romanization: row.romanization,
    translatedText: row.translatedText,
    audioSource: parseAudioSource(row.audioSource),
    durationMs: row.durationMs,
    llmModel: row.llmModel,
    createdAt: row.createdAt,
  };
}

export function parseMeetingSummaryJson(raw: string | null): MeetingSummary | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<MeetingSummary>;
    if (!parsed || typeof parsed.overview !== "string") return null;
    return {
      overview: parsed.overview,
      keyPoints: Array.isArray(parsed.keyPoints)
        ? parsed.keyPoints.filter((v): v is string => typeof v === "string")
        : [],
      decisions: Array.isArray(parsed.decisions)
        ? parsed.decisions.filter((v): v is string => typeof v === "string")
        : [],
      actionItems: Array.isArray(parsed.actionItems)
        ? parsed.actionItems.filter((v): v is string => typeof v === "string")
        : [],
    };
  } catch {
    return null;
  }
}
