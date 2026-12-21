import { z } from "zod";
import { ValidationError } from "@/src/domain/errors/domain-error";
import { toMeetingSessionDetailDto } from "@/src/infrastructure/http/meeting-dtos";
import {
  getOrCreateCorrelationId,
  jsonResponse,
  toProblemResponse,
} from "@/src/infrastructure/http/problem-details";
import { getPublicRequestContext } from "@/src/infrastructure/http/request-context";

const updateMeetingBodySchema = z.object({
  title: z.string().optional(),
  sourceLang: z.enum(["zh", "id", "en"]).optional(),
  targetLang: z.enum(["zh", "id", "en"]).optional(),
  directionMode: z.enum(["one_way", "two_way"]).optional(),
});

interface RouteContext {
  readonly params: Promise<{ readonly id: string }>;
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const correlationId = getOrCreateCorrelationId(request);

  try {
    const { container, workspaceUserId } = await getPublicRequestContext(request);
    const { id } = await context.params;
    const session = await container.getMeetingSession.execute({
      userId: workspaceUserId,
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
    const { container, workspaceUserId } = await getPublicRequestContext(request);
    const { id } = await context.params;

    let rawJson: unknown;
    try {
      rawJson = await request.json();
    } catch {
      throw new ValidationError("Request body must be valid JSON.");
    }

    const parsed = updateMeetingBodySchema.parse(rawJson);
    const updated = await container.updateMeetingSession.execute({
      userId: workspaceUserId,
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
    const { container, workspaceUserId } = await getPublicRequestContext(request);
    const { id } = await context.params;

    await container.deleteMeetingSession.execute({
      userId: workspaceUserId,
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
