import { ZodError } from "zod";
import type { UserHistoryDetail, UserHistorySummary } from "@/src/domain/entities/translation";
import { DomainError } from "@/src/domain/errors/domain-error";
import { logStructured } from "@/src/infrastructure/http/logger";

export interface ProblemDetailsBody {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail: string;
  readonly code: string;
  readonly instance?: string;
  readonly correlationId: string;
  readonly retryable?: boolean;
  readonly fieldErrors?: Readonly<Record<string, string>>;
}

export function getOrCreateCorrelationId(request: Request): string {
  const incoming = request.headers.get("x-correlation-id")?.trim();
  if (incoming && incoming.length <= 64 && /^[a-zA-Z0-9_-]+$/.test(incoming)) {
    return incoming;
  }
  return crypto.randomUUID();
}

export function toProblemResponse(
  error: unknown,
  request: Request,
  correlationId: string,
): Response {
  const pathname = new URL(request.url).pathname;

  if (error instanceof DomainError) {
    const body: ProblemDetailsBody = {
      type: `https://voicesense.charlymicolas21.workers.dev/problems/${error.code.toLowerCase()}`,
      title: error.title,
      status: error.status,
      detail: error.detail,
      code: error.code,
      instance: pathname,
      correlationId,
      ...(error.retryable ? { retryable: true } : {}),
      ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}),
    };

    const headers = new Headers({
      "Content-Type": "application/problem+json; charset=utf-8",
      "X-Correlation-ID": correlationId,
    });
    if (error.retryAfterSeconds) {
      headers.set("Retry-After", String(error.retryAfterSeconds));
    }

    if (error.status >= 500) {
      logStructured("error", "Domain server error", {
        correlationId,
        code: error.code,
        status: error.status,
        path: pathname,
      });
    }

    return new Response(JSON.stringify(body), { status: error.status, headers });
  }

  if (error instanceof ZodError) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of error.issues) {
      const key = issue.path.join(".") || "body";
      if (!fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }

    const body: ProblemDetailsBody = {
      type: "https://voicesense.charlymicolas21.workers.dev/problems/validation_error",
      title: "Input tidak valid",
      status: 400,
      detail: "Beberapa data permintaan tidak memenuhi format yang diharapkan.",
      code: "VALIDATION_ERROR",
      instance: pathname,
      correlationId,
      fieldErrors,
    };

    return new Response(JSON.stringify(body), {
      status: 400,
      headers: {
        "Content-Type": "application/problem+json; charset=utf-8",
        "X-Correlation-ID": correlationId,
      },
    });
  }

  logStructured("error", "Unhandled API error", {
    correlationId,
    path: pathname,
    errorName: error instanceof Error ? error.name : "UnknownError",
  });

  const fallbackBody: ProblemDetailsBody = {
    type: "https://voicesense.charlymicolas21.workers.dev/problems/internal_error",
    title: "Terjadi kesalahan internal",
    status: 500,
    detail: "Terjadi kendala saat memproses permintaan. Silakan coba beberapa saat lagi.",
    code: "INTERNAL_ERROR",
    instance: pathname,
    correlationId,
    retryable: true,
  };

  return new Response(JSON.stringify(fallbackBody), {
    status: 500,
    headers: {
      "Content-Type": "application/problem+json; charset=utf-8",
      "X-Correlation-ID": correlationId,
    },
  });
}

export function jsonResponse(
  payload: unknown,
  status: number,
  correlationId: string,
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "X-Correlation-ID": correlationId,
      "Cache-Control": "no-store",
    },
  });
}

export interface HistorySummaryDto {
  readonly id: string;
  readonly translationId: string;
  readonly title: string;
  readonly artist: string;
  readonly releaseYear: number | null;
  readonly confidence: UserHistorySummary["confidence"];
  readonly isCustomized: boolean;
  readonly emotionalTone: string;
  readonly lineCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface HistoryDetailDto extends HistorySummaryDto {
  readonly detectedTitle: string;
  readonly detectedArtist: string;
  readonly detectedReleaseYear: number | null;
  readonly customTitle: string | null;
  readonly customArtist: string | null;
  readonly customReleaseYear: number | null;
  readonly translatedLines: UserHistoryDetail["translatedLines"];
  readonly songMeaning: UserHistoryDetail["songMeaning"];
  readonly sourceLang: string;
  readonly targetLang: string;
  readonly llmModel: string;
  readonly fromCache: boolean;
}

export function toHistorySummaryDto(summary: UserHistorySummary): HistorySummaryDto {
  return {
    id: summary.id,
    translationId: summary.translationId,
    title: summary.title,
    artist: summary.artist,
    releaseYear: summary.releaseYear,
    confidence: summary.confidence,
    isCustomized: summary.isCustomized,
    emotionalTone: summary.emotionalTone,
    lineCount: summary.lineCount,
    createdAt: summary.createdAt.toISOString(),
    updatedAt: summary.updatedAt.toISOString(),
  };
}

export function toHistoryDetailDto(detail: UserHistoryDetail): HistoryDetailDto {
  return {
    ...toHistorySummaryDto(detail),
    detectedTitle: detail.detectedTitle,
    detectedArtist: detail.detectedArtist,
    detectedReleaseYear: detail.detectedReleaseYear,
    customTitle: detail.customTitle,
    customArtist: detail.customArtist,
    customReleaseYear: detail.customReleaseYear,
    translatedLines: detail.translatedLines,
    songMeaning: detail.songMeaning,
    sourceLang: detail.sourceLang,
    targetLang: detail.targetLang,
    llmModel: detail.llmModel,
    fromCache: detail.fromCache,
  };
}
