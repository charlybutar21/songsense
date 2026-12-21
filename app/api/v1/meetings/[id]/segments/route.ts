import { z } from "zod";
import { ValidationError } from "@/src/domain/errors/domain-error";
import { logStructured } from "@/src/infrastructure/http/logger";
import { toMeetingSegmentDto } from "@/src/infrastructure/http/meeting-dtos";
import {
  getOrCreateCorrelationId,
  jsonResponse,
  toProblemResponse,
} from "@/src/infrastructure/http/problem-details";
import { getPublicRequestContext } from "@/src/infrastructure/http/request-context";

const interpretSegmentBodySchema = z
  .object({
    audioBase64: z.string().min(32).optional(),
    mimeType: z.string().optional().default("audio/wav"),
    transcriptText: z.string().trim().min(1).max(2_000).optional(),
    detectedLang: z.string().max(16).optional(),
    audioSource: z.enum(["mic", "tab", "mixed"]).optional().default("mic"),
    durationMs: z.number().min(0).max(60_000).optional().default(0),
    sourceLang: z.enum(["zh", "id", "en"]).optional(),
    targetLang: z.enum(["zh", "id", "en"]).optional(),
    directionMode: z.enum(["one_way", "two_way"]).optional(),
  })
  .refine((data) => Boolean(data.audioBase64 || data.transcriptText), {
    message: "Either audio data or transcript text is required.",
  });

interface RouteContext {
  readonly params: Promise<{ readonly id: string }>;
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  const correlationId = getOrCreateCorrelationId(request);
  const startedAt = Date.now();

  try {
    const { container, workspaceUserId, clientRateLimitScope } =
      await getPublicRequestContext(request);
    const { id } = await context.params;

    let rawJson: unknown;
    try {
      rawJson = await request.json();
    } catch {
      throw new ValidationError("Request body must be valid JSON.");
    }

    const parsed = interpretSegmentBodySchema.parse(rawJson);
    const idempotencyKey = request.headers.get("idempotency-key");

    const result = await container.interpretMeetingAudio.execute({
      userId: workspaceUserId,
      sessionId: id,
      audioBase64: parsed.audioBase64,
      mimeType: parsed.mimeType,
      transcriptText: parsed.transcriptText,
      detectedLang: parsed.detectedLang,
      audioSource: parsed.audioSource,
      durationMs: parsed.durationMs,
      sourceLang: parsed.sourceLang,
      targetLang: parsed.targetLang,
      directionMode: parsed.directionMode,
      idempotencyKey,
      rateLimitScope: clientRateLimitScope,
    });

    logStructured("info", "Live translate segment processed", {
      correlationId,
      clientScope: clientRateLimitScope,
      sessionId: id,
      mode: parsed.transcriptText ? "text" : "audio",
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
