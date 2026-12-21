import { z } from "zod";
import { ValidationError } from "@/src/domain/errors/domain-error";
import { getRequestContext } from "@/src/infrastructure/http/auth-guard";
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

const createMeetingBodySchema = z.object({
  title: z.string().optional(),
  sourceLang: z.enum(["zh", "en", "ja", "ko", "auto"]).optional().default("zh"),
  targetLang: z.enum(["id", "en"]).optional().default("id"),
  directionMode: z.enum(["one_way", "two_way"]).optional().default("two_way"),
});

export async function GET(request: Request): Promise<Response> {
  const correlationId = getOrCreateCorrelationId(request);

  try {
    const { container, user } = await getRequestContext(request);
    const url = new URL(request.url);
    const query = url.searchParams.get("q") ?? undefined;
    const cursor = url.searchParams.get("cursor") ?? undefined;
    const limitRaw = url.searchParams.get("limit");
    const limit = limitRaw ? Number.parseInt(limitRaw, 10) : undefined;

    const page = await container.listMeetingSessions.execute({
      userId: user.id,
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
    const { container, user } = await getRequestContext(request);

    let rawJson: unknown = {};
    const contentLength = request.headers.get("content-length");
    if (contentLength !== "0") {
      try {
        rawJson = await request.json();
      } catch {
        throw new ValidationError("Body permintaan harus berupa JSON yang valid.");
      }
    }

    const parsed = createMeetingBodySchema.parse(rawJson);
    const session = await container.createMeetingSession.execute({
      userId: user.id,
      title: parsed.title,
      sourceLang: parsed.sourceLang,
      targetLang: parsed.targetLang,
      directionMode: parsed.directionMode,
    });

    logStructured("info", "Meeting session created", {
      correlationId,
      userId: user.id,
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
