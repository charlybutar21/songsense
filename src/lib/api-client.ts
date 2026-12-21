import type {
  MeetingAudioSource,
  MeetingDirectionMode,
  MeetingSourceLang,
  MeetingTargetLang,
} from "@/src/domain/entities/meeting";
import type { HistorySortOption } from "@/src/domain/services/history-organizer.service";
import type {
  MeetingSegmentDto,
  MeetingSessionDetailDto,
  MeetingSessionSummaryDto,
} from "@/src/infrastructure/http/meeting-dtos";
import type {
  HistoryDetailDto,
  HistorySummaryDto,
  ProblemDetailsBody,
} from "@/src/infrastructure/http/problem-details";

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly title: string;
  public readonly retryable: boolean;
  public readonly fieldErrors?: Readonly<Record<string, string>>;

  constructor(problem: {
    status: number;
    code: string;
    title: string;
    detail: string;
    retryable?: boolean;
    fieldErrors?: Readonly<Record<string, string>>;
  }) {
    super(problem.detail);
    this.name = "ApiClientError";
    this.status = problem.status;
    this.code = problem.code;
    this.title = problem.title;
    this.retryable = problem.retryable ?? false;
    this.fieldErrors = problem.fieldErrors;
  }
}

async function parseErrorResponse(response: Response): Promise<never> {
  let payload: Partial<ProblemDetailsBody> & { message?: string } = {};
  try {
    payload = (await response.json()) as Partial<ProblemDetailsBody> & { message?: string };
  } catch {
    // Non-JSON upstream error fallback
  }

  throw new ApiClientError({
    status: response.status,
    code: payload.code ?? `HTTP_${response.status}`,
    title: payload.title ?? "Permintaan gagal",
    detail:
      payload.detail ??
      payload.message ??
      "Terjadi kendala saat menghubungi server. Silakan coba lagi.",
    retryable: payload.retryable ?? response.status >= 500,
    fieldErrors: payload.fieldErrors,
  });
}

export const apiClient = {
  async signUp(input: { name: string; email: string; password: string }): Promise<void> {
    const response = await fetch("/api/auth/sign-up/email", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });

    if (!response.ok) {
      await parseErrorResponse(response);
    }
  },

  async signIn(input: { email: string; password: string }): Promise<void> {
    const response = await fetch("/api/auth/sign-in/email", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });

    if (!response.ok) {
      await parseErrorResponse(response);
    }
  },

  async signOut(): Promise<void> {
    const response = await fetch("/api/auth/sign-out", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    if (!response.ok) {
      await parseErrorResponse(response);
    }
  },

  async listHistory(params?: {
    query?: string;
    cursor?: string;
    limit?: number;
    sort?: HistorySortOption;
  }): Promise<{ items: HistorySummaryDto[]; nextCursor: string | null; totalCount: number }> {
    const search = new URLSearchParams();
    if (params?.query) search.set("q", params.query);
    if (params?.cursor) search.set("cursor", params.cursor);
    if (params?.limit) search.set("limit", String(params.limit));
    if (params?.sort) search.set("sort", params.sort);

    const qs = search.toString();
    const response = await fetch(`/api/v1/translations${qs ? `?${qs}` : ""}`, {
      method: "GET",
      credentials: "include",
    });

    if (!response.ok) {
      await parseErrorResponse(response);
    }

    return (await response.json()) as {
      items: HistorySummaryDto[];
      nextCursor: string | null;
      totalCount: number;
    };
  },

  async getHistoryDetail(historyId: string): Promise<HistoryDetailDto> {
    const response = await fetch(`/api/v1/translations/${encodeURIComponent(historyId)}`, {
      method: "GET",
      credentials: "include",
    });

    if (!response.ok) {
      await parseErrorResponse(response);
    }

    const body = (await response.json()) as { data: HistoryDetailDto };
    return body.data;
  },

  async translateLyrics(input: {
    rawLyrics: string;
    forceRetranslate?: boolean;
    idempotencyKey?: string;
  }): Promise<HistoryDetailDto> {
    const key = input.idempotencyKey ?? crypto.randomUUID();
    const response = await fetch("/api/v1/translations", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": key,
      },
      body: JSON.stringify({
        rawLyrics: input.rawLyrics,
        forceRetranslate: input.forceRetranslate ?? false,
      }),
    });

    if (!response.ok) {
      await parseErrorResponse(response);
    }

    const body = (await response.json()) as { data: HistoryDetailDto };
    return body.data;
  },

  async updateMetadata(
    historyId: string,
    input: { title: string; artist: string; releaseYear?: number | null },
  ): Promise<HistoryDetailDto> {
    const response = await fetch(`/api/v1/translations/${encodeURIComponent(historyId)}`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });

    if (!response.ok) {
      await parseErrorResponse(response);
    }

    const body = (await response.json()) as { data: HistoryDetailDto };
    return body.data;
  },

  async deleteHistory(historyId: string): Promise<void> {
    const response = await fetch(`/api/v1/translations/${encodeURIComponent(historyId)}`, {
      method: "DELETE",
      credentials: "include",
    });

    if (!response.ok) {
      await parseErrorResponse(response);
    }
  },

  async listMeetings(params?: {
    query?: string;
    cursor?: string;
    limit?: number;
  }): Promise<{ items: MeetingSessionSummaryDto[]; nextCursor: string | null }> {
    const search = new URLSearchParams();
    if (params?.query) search.set("q", params.query);
    if (params?.cursor) search.set("cursor", params.cursor);
    if (params?.limit) search.set("limit", String(params.limit));

    const qs = search.toString();
    const response = await fetch(`/api/v1/meetings${qs ? `?${qs}` : ""}`, {
      method: "GET",
      credentials: "include",
    });

    if (!response.ok) {
      await parseErrorResponse(response);
    }

    return (await response.json()) as {
      items: MeetingSessionSummaryDto[];
      nextCursor: string | null;
    };
  },

  async createMeeting(input?: {
    title?: string;
    sourceLang?: MeetingSourceLang;
    targetLang?: MeetingTargetLang;
    directionMode?: MeetingDirectionMode;
  }): Promise<MeetingSessionDetailDto> {
    const response = await fetch("/api/v1/meetings", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input ?? {}),
    });

    if (!response.ok) {
      await parseErrorResponse(response);
    }

    const body = (await response.json()) as { data: MeetingSessionDetailDto };
    return body.data;
  },

  async getMeetingDetail(sessionId: string): Promise<MeetingSessionDetailDto> {
    const response = await fetch(`/api/v1/meetings/${encodeURIComponent(sessionId)}`, {
      method: "GET",
      credentials: "include",
    });

    if (!response.ok) {
      await parseErrorResponse(response);
    }

    const body = (await response.json()) as { data: MeetingSessionDetailDto };
    return body.data;
  },

  async updateMeeting(
    sessionId: string,
    input: {
      title?: string;
      sourceLang?: MeetingSourceLang;
      targetLang?: MeetingTargetLang;
      directionMode?: MeetingDirectionMode;
    },
  ): Promise<MeetingSessionDetailDto> {
    const response = await fetch(`/api/v1/meetings/${encodeURIComponent(sessionId)}`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });

    if (!response.ok) {
      await parseErrorResponse(response);
    }

    const body = (await response.json()) as { data: MeetingSessionDetailDto };
    return body.data;
  },

  async deleteMeeting(sessionId: string): Promise<void> {
    const response = await fetch(`/api/v1/meetings/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
      credentials: "include",
    });

    if (!response.ok) {
      await parseErrorResponse(response);
    }
  },

  async interpretMeetingAudio(
    sessionId: string,
    input: {
      audioBase64?: string;
      mimeType?: string;
      transcriptText?: string;
      detectedLang?: string;
      audioSource: MeetingAudioSource;
      durationMs: number;
      sourceLang?: MeetingSourceLang;
      targetLang?: MeetingTargetLang;
      directionMode?: MeetingDirectionMode;
      idempotencyKey?: string;
    },
  ): Promise<{ skipped: boolean; reason?: string; data: MeetingSegmentDto | null }> {
    const key = input.idempotencyKey ?? crypto.randomUUID();
    const response = await fetch(`/api/v1/meetings/${encodeURIComponent(sessionId)}/segments`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": key,
      },
      body: JSON.stringify({
        ...(input.audioBase64 ? { audioBase64: input.audioBase64 } : {}),
        ...(input.mimeType ? { mimeType: input.mimeType } : {}),
        ...(input.transcriptText ? { transcriptText: input.transcriptText } : {}),
        ...(input.detectedLang ? { detectedLang: input.detectedLang } : {}),
        audioSource: input.audioSource,
        durationMs: input.durationMs,
        sourceLang: input.sourceLang,
        targetLang: input.targetLang,
        directionMode: input.directionMode,
      }),
    });

    if (!response.ok) {
      await parseErrorResponse(response);
    }

    return (await response.json()) as {
      skipped: boolean;
      reason?: string;
      data: MeetingSegmentDto | null;
    };
  },

  async summarizeMeeting(sessionId: string): Promise<MeetingSessionDetailDto> {
    const response = await fetch(`/api/v1/meetings/${encodeURIComponent(sessionId)}/summary`, {
      method: "POST",
      credentials: "include",
    });

    if (!response.ok) {
      await parseErrorResponse(response);
    }

    const body = (await response.json()) as { data: MeetingSessionDetailDto };
    return body.data;
  },
};
