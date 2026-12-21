import { getRequestContext } from "@/src/infrastructure/http/auth-guard";
import { logStructured } from "@/src/infrastructure/http/logger";
import { toMeetingSessionDetailDto } from "@/src/infrastructure/http/meeting-dtos";
import {
  getOrCreateCorrelationId,
  jsonResponse,
  toProblemResponse,
} from "@/src/infrastructure/http/problem-details";

interface RouteContext {
  readonly params: Promise<{ readonly id: string }>;
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  const correlationId = getOrCreateCorrelationId(request);
  const startedAt = Date.now();

  try {
    const { container, user } = await getRequestContext(request);
    const { id } = await context.params;

    const updated = await container.summarizeMeeting.execute({
      userId: user.id,
      sessionId: id,
    });

    logStructured("info", "Meeting summary generated", {
      correlationId,
      userId: user.id,
      sessionId: id,
      segmentCount: updated.segmentCount,
      durationMs: Date.now() - startedAt,
    });

    return jsonResponse({ data: toMeetingSessionDetailDto(updated) }, 200, correlationId);
  } catch (error) {
    return toProblemResponse(error, request, correlationId);
  }
}
