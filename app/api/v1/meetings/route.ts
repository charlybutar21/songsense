import { z } from "zod";
import { ValidationError } from "@/src/domain/errors/domain-error";
import { logStructured } from "@/src/infrastructure/http/logger";
import {
  toMeetingSessionDetailDto,
  toMeetingSessionSummaryDto,
} from "@/src/infrastructure/http/meeting-dtos";
import {
  getOrCreateCorrelationId,
  jsonResponse,
  toProblemResponse,
} from "@/src/infrastructure/http/problem-details";
import { getPublicRequestContext } from "@/src/infrastructure/http/request-context";

const createMeetingBodySchema = z.object({
  title: z.string().optional(),
  sourceLang: z.enum(["zh", "id", "en"]).optional().default("zh"),
  targetLang: z.enum(["zh", "id", "en"]).optional().default("id"),
  directionMode: z.enum(["one_way", "two_way"]).optional().default("one_way"),
});

export async function GET(request: Request): Promise<Response> {
  const correlationId = getOrCreateCorrelationId(request);

  try {
    const { container, workspaceUserId } = await getPublicRequestContext(request);
    const url = new URL(request.url);
    const query = url.searchParams.get("q") ?? undefined;
    const cursor = url.searchParams.get("cursor") ?? undefined;
    const limitRaw = url.searchParams.get("limit");
    const limit = limitRaw ? Number.parseInt(limitRaw, 10) : undefined;

    const page = await container.listMeetingSessions.execute({
      userId: workspaceUserId,
      query,
      cursor,
      limit: Number.isFinite(limit) ? limit : undefined,
    });

    return jsonResponse(
      {
        items: page.items.map(toMeetingSessionSummaryDto),
        nextCursor: page.nextCursor,
      },
      200,
      correlationId,
    );
  } catch (error) {
    return toProblemResponse(error, request, correlationId);
  }
}

export async function POST(request: Request): Promise<Response> {
  const correlationId = getOrCreateCorrelationId(request);

  try {
    const { container, workspaceUserId } = await getPublicRequestContext(request);

    let rawJson: unknown = {};
    const contentLength = request.headers.get("content-length");
    if (contentLength !== "0") {
      try {
        rawJson = await request.json();
      } catch {
        throw new ValidationError("Request body must be valid JSON.");
      }
    }

    const parsed = createMeetingBodySchema.parse(rawJson);
    const session = await container.createMeetingSession.execute({
      userId: workspaceUserId,
      title: parsed.title,
      sourceLang: parsed.sourceLang,
      targetLang: parsed.targetLang,
      directionMode: parsed.directionMode,
    });

    logStructured("info", "Live Translate session created", {
      correlationId,
      sessionId: session.id,
      sourceLang: session.sourceLang,
      targetLang: session.targetLang,
      directionMode: session.directionMode,
    });

    return jsonResponse({ data: toMeetingSessionDetailDto(session) }, 201, correlationId);
  } catch (error) {
    return toProblemResponse(error, request, correlationId);
  }
}
