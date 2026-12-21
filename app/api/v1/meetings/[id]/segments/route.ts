import { z } from "zod";
import { ValidationError } from "@/src/domain/errors/domain-error";
import { getRequestContext } from "@/src/infrastructure/http/auth-guard";
import { logStructured } from "@/src/infrastructure/http/logger";
import { toMeetingSegmentDto } from "@/src/infrastructure/http/meeting-dtos";
import {
  getOrCreateCorrelationId,
  jsonResponse,
  toProblemResponse,
} from "@/src/infrastructure/http/problem-details";

const interpretSegmentBodySchema = z.object({
  audioBase64: z.string({ error: "Data audio wajib dikirim." }).min(32),
  mimeType: z.string().default("audio/wav"),
  audioSource: z.enum(["mic", "tab", "mixed"]).optional().default("mic"),
  durationMs: z.number().min(0).max(60_000).optional().default(0),
  sourceLang: z.enum(["zh", "en", "ja", "ko", "auto"]).optional(),
  targetLang: z.enum(["id", "en"]).optional(),
  directionMode: z.enum(["one_way", "two_way"]).optional(),
});

interface RouteContext {
  readonly params: Promise<{ readonly id: string }>;
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  const correlationId = getOrCreateCorrelationId(request);
  const startedAt = Date.now();

  try {
    const { container, user } = await getRequestContext(request);
    const { id } = await context.params;

    let rawJson: unknown;
    try {
      rawJson = await request.json();
    } catch {
      throw new ValidationError("Body permintaan harus berupa JSON yang valid.");
    }

    const parsed = interpretSegmentBodySchema.parse(rawJson);
    const idempotencyKey = request.headers.get("idempotency-key");

    const result = await container.interpretMeetingAudio.execute({
      userId: user.id,
      sessionId: id,
      audioBase64: parsed.audioBase64,
      mimeType: parsed.mimeType,
      audioSource: parsed.audioSource,
      durationMs: parsed.durationMs,
      sourceLang: parsed.sourceLang,
      targetLang: parsed.targetLang,
      directionMode: parsed.directionMode,
      idempotencyKey,
    });

    logStructured("info", "Live audio segment interpreted", {
      correlationId,
      userId: user.id,
      sessionId: id,
      skipped: result.skipped,
      audioSource: parsed.audioSource,
      audioDurationMs: Math.round(parsed.durationMs),
      detectedLang: result.segment?.detectedLang ?? null,
      model: result.segment?.llmModel ?? null,
      processingMs: Date.now() - startedAt,
    });

    if (result.skipped || !result.segment) {
      return jsonResponse(
        {
          skipped: true,
          reason: result.reason ?? "NO_SPEECH",
          data: null,
        },
        200,
        correlationId,
      );
    }

    return jsonResponse(
      {
        skipped: false,
        data: toMeetingSegmentDto(result.segment),
      },
      result.created ? 201 : 200,
      correlationId,
    );
  } catch (error) {
    return toProblemResponse(error, request, correlationId);
  }
}
