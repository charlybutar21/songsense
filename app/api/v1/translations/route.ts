import { z } from "zod";
import { ValidationError } from "@/src/domain/errors/domain-error";
import { logStructured } from "@/src/infrastructure/http/logger";
import {
  getOrCreateCorrelationId,
  jsonResponse,
  toHistoryDetailDto,
  toHistorySummaryDto,
  toProblemResponse,
} from "@/src/infrastructure/http/problem-details";
import { getPublicRequestContext } from "@/src/infrastructure/http/request-context";

const createTranslationBodySchema = z.object({
  rawLyrics: z.string({ error: "Song lyrics are required." }),
  forceRetranslate: z.boolean().optional().default(false),
});

export async function GET(request: Request): Promise<Response> {
  const correlationId = getOrCreateCorrelationId(request);

  try {
    const { container, workspaceUserId } = await getPublicRequestContext(request);
    const url = new URL(request.url);
    const query = url.searchParams.get("q") ?? undefined;
    const cursor = url.searchParams.get("cursor") ?? undefined;
    const sort = url.searchParams.get("sort") ?? undefined;
    const limitRaw = url.searchParams.get("limit");
    const limit = limitRaw ? Number.parseInt(limitRaw, 10) : undefined;

    const page = await container.listUserHistory.execute({
      userId: workspaceUserId,
      query,
      cursor,
      sort,
      limit: Number.isFinite(limit) ? limit : undefined,
    });

    return jsonResponse(
      {
        items: page.items.map(toHistorySummaryDto),
        nextCursor: page.nextCursor,
        totalCount: page.totalCount,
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
  const startedAt = Date.now();

  try {
    const { container, workspaceUserId, clientRateLimitScope } =
      await getPublicRequestContext(request);

    let rawJson: unknown;
    try {
      rawJson = await request.json();
    } catch {
      throw new ValidationError("Request body must be valid JSON.");
    }

    const parsed = createTranslationBodySchema.parse(rawJson);
    const idempotencyKey = request.headers.get("idempotency-key");

    const result = await container.translateLyrics.execute({
      userId: workspaceUserId,
      rawLyrics: parsed.rawLyrics,
      idempotencyKey,
      forceRetranslate: parsed.forceRetranslate,
      rateLimitScope: clientRateLimitScope,
    });

    logStructured("info", "Lyric translation completed", {
      correlationId,
      clientScope: clientRateLimitScope,
      historyId: result.item.id,
      fromCache: result.item.fromCache,
      model: result.item.llmModel,
      lineCount: result.item.lineCount,
      durationMs: Date.now() - startedAt,
    });

    return jsonResponse(
      { data: toHistoryDetailDto(result.item) },
      result.created ? 201 : 200,
      correlationId,
    );
  } catch (error) {
    return toProblemResponse(error, request, correlationId);
  }
}
