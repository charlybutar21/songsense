import { z } from "zod";
import { ValidationError } from "@/src/domain/errors/domain-error";
import { getRequestContext } from "@/src/infrastructure/http/auth-guard";
import { toMeetingSessionDetailDto } from "@/src/infrastructure/http/meeting-dtos";
import {
  getOrCreateCorrelationId,
  jsonResponse,
  toProblemResponse,
} from "@/src/infrastructure/http/problem-details";

const updateMeetingBodySchema = z.object({
  title: z.string().optional(),
  sourceLang: z.enum(["zh", "en", "ja", "ko", "auto"]).optional(),
  targetLang: z.enum(["id", "en"]).optional(),
  directionMode: z.enum(["one_way", "two_way"]).optional(),
});

interface RouteContext {
  readonly params: Promise<{ readonly id: string }>;
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const correlationId = getOrCreateCorrelationId(request);

  try {
    const { container, user } = await getRequestContext(request);
    const { id } = await context.params;
    const session = await container.getMeetingSession.execute({
      userId: user.id,
      sessionId: id,
    });

    return jsonResponse({ data: toMeetingSessionDetailDto(session) }, 200, correlationId);
  } catch (error) {
    return toProblemResponse(error, request, correlationId);
  }
}

export async function PATCH(request: Request, context: RouteContext): Promise<Response> {
  const correlationId = getOrCreateCorrelationId(request);

  try {
    const { container, user } = await getRequestContext(request);
    const { id } = await context.params;

    let rawJson: unknown;
    try {
      rawJson = await request.json();
    } catch {
      throw new ValidationError("Body permintaan harus berupa JSON yang valid.");
    }

    const parsed = updateMeetingBodySchema.parse(rawJson);
    const updated = await container.updateMeetingSession.execute({
      userId: user.id,
      sessionId: id,
      title: parsed.title,
      sourceLang: parsed.sourceLang,
      targetLang: parsed.targetLang,
      directionMode: parsed.directionMode,
    });

    return jsonResponse({ data: toMeetingSessionDetailDto(updated) }, 200, correlationId);
  } catch (error) {
    return toProblemResponse(error, request, correlationId);
  }
}

export async function DELETE(request: Request, context: RouteContext): Promise<Response> {
  const correlationId = getOrCreateCorrelationId(request);

  try {
    const { container, user } = await getRequestContext(request);
    const { id } = await context.params;

    await container.deleteMeetingSession.execute({
      userId: user.id,
      sessionId: id,
    });

    return new Response(null, {
      status: 204,
      headers: { "X-Correlation-ID": correlationId },
    });
  } catch (error) {
    return toProblemResponse(error, request, correlationId);
  }
}
