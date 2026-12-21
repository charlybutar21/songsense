import { z } from "zod";
import { ValidationError } from "@/src/domain/errors/domain-error";
import {
  getOrCreateCorrelationId,
  jsonResponse,
  toHistoryDetailDto,
  toProblemResponse,
} from "@/src/infrastructure/http/problem-details";
import { getPublicRequestContext } from "@/src/infrastructure/http/request-context";

const updateMetadataBodySchema = z.object({
  title: z.string({ error: "Song title is required." }),
  artist: z.string({ error: "Artist name is required." }),
  releaseYear: z.number().int().nullable().optional(),
});

interface RouteContext {
  readonly params: Promise<{ readonly id: string }>;
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const correlationId = getOrCreateCorrelationId(request);

  try {
    const { container, workspaceUserId } = await getPublicRequestContext(request);
    const { id } = await context.params;
    const item = await container.getUserHistoryItem.execute({
      userId: workspaceUserId,
      historyId: id,
    });

    return jsonResponse({ data: toHistoryDetailDto(item) }, 200, correlationId);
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

    const parsed = updateMetadataBodySchema.parse(rawJson);
    const updated = await container.updateHistoryMetadata.execute({
      userId: workspaceUserId,
      historyId: id,
      title: parsed.title,
      artist: parsed.artist,
      releaseYear: parsed.releaseYear,
    });

    return jsonResponse({ data: toHistoryDetailDto(updated) }, 200, correlationId);
  } catch (error) {
    return toProblemResponse(error, request, correlationId);
  }
}

export async function DELETE(request: Request, context: RouteContext): Promise<Response> {
  const correlationId = getOrCreateCorrelationId(request);

  try {
    const { container, workspaceUserId } = await getPublicRequestContext(request);
    const { id } = await context.params;

    await container.deleteHistoryItem.execute({
      userId: workspaceUserId,
      historyId: id,
    });

    return new Response(null, {
      status: 204,
      headers: { "X-Correlation-ID": correlationId },
    });
  } catch (error) {
    return toProblemResponse(error, request, correlationId);
  }
}
