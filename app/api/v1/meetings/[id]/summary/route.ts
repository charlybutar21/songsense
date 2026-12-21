import { logStructured } from "@/src/infrastructure/http/logger";
import { toMeetingSessionDetailDto } from "@/src/infrastructure/http/meeting-dtos";
import {
  getOrCreateCorrelationId,
  jsonResponse,
  toProblemResponse,
} from "@/src/infrastructure/http/problem-details";
import { getPublicRequestContext } from "@/src/infrastructure/http/request-context";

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

    const updated = await container.summarizeMeeting.execute({
      userId: workspaceUserId,
      sessionId: id,
      rateLimitScope: clientRateLimitScope,
    });

    logStructured("info", "Live Translate summary generated", {
      correlationId,
      clientScope: clientRateLimitScope,
      sessionId: id,
      segmentCount: updated.segmentCount,
      durationMs: Date.now() - startedAt,
    });

    return jsonResponse({ data: toMeetingSessionDetailDto(updated) }, 200, correlationId);
  } catch (error) {
    return toProblemResponse(error, request, correlationId);
  }
}
