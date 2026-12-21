import type {
  MeetingAudioSource,
  MeetingDirectionMode,
  MeetingSegment,
  MeetingSessionDetail,
  MeetingSessionSummary,
  MeetingSourceLang,
  MeetingSummary,
  MeetingTargetLang,
} from "@/src/domain/entities/meeting";

export interface MeetingSegmentDto {
  readonly id: string;
  readonly sessionId: string;
  readonly sequenceNo: number;
  readonly detectedLang: string;
  readonly originalText: string;
  readonly romanization: string | null;
  readonly translatedText: string;
  readonly audioSource: MeetingAudioSource;
  readonly durationMs: number;
  readonly llmModel: string;
  readonly createdAt: string;
}

export interface MeetingSessionSummaryDto {
  readonly id: string;
  readonly title: string;
  readonly sourceLang: MeetingSourceLang;
  readonly targetLang: MeetingTargetLang;
  readonly directionMode: MeetingDirectionMode;
  readonly segmentCount: number;
  readonly hasSummary: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface MeetingSessionDetailDto extends MeetingSessionSummaryDto {
  readonly summary: MeetingSummary | null;
  readonly segments: readonly MeetingSegmentDto[];
}

export function toMeetingSegmentDto(segment: MeetingSegment): MeetingSegmentDto {
  return {
    id: segment.id,
    sessionId: segment.sessionId,
    sequenceNo: segment.sequenceNo,
    detectedLang: segment.detectedLang,
    originalText: segment.originalText,
    romanization: segment.romanization,
    translatedText: segment.translatedText,
    audioSource: segment.audioSource,
    durationMs: segment.durationMs,
    llmModel: segment.llmModel,
    createdAt: segment.createdAt.toISOString(),
  };
}

export function toMeetingSessionSummaryDto(
  summary: MeetingSessionSummary,
): MeetingSessionSummaryDto {
  return {
    id: summary.id,
    title: summary.title,
    sourceLang: summary.sourceLang,
    targetLang: summary.targetLang,
    directionMode: summary.directionMode,
    segmentCount: summary.segmentCount,
    hasSummary: summary.hasSummary,
    createdAt: summary.createdAt.toISOString(),
    updatedAt: summary.updatedAt.toISOString(),
  };
}

export function toMeetingSessionDetailDto(
  detail: MeetingSessionDetail,
): MeetingSessionDetailDto {
  return {
    ...toMeetingSessionSummaryDto(detail),
    summary: detail.summary,
    segments: detail.segments.map(toMeetingSegmentDto),
  };
}
