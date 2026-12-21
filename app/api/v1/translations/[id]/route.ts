import { z } from "zod";
import { ValidationError } from "@/src/domain/errors/domain-error";
import { getRequestContext } from "@/src/infrastructure/http/auth-guard";
import {
  getOrCreateCorrelationId,
  jsonResponse,
  toHistoryDetailDto,
  toProblemResponse,
} from "@/src/infrastructure/http/problem-details";

const updateMetadataBodySchema = z.object({
  title: z.string({ error: "Judul lagu wajib diisi." }),
  artist: z.string({ error: "Nama penyanyi wajib diisi." }),
  releaseYear: z.number().int().nullable().optional(),
});

interface RouteContext {
  readonly params: Promise<{ readonly id: string }>;
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const correlationId = getOrCreateCorrelationId(request);

  try {
    const { container, user } = await getRequestContext(request);
    const { id } = await context.params;
    const item = await container.getUserHistoryItem.execute({
      userId: user.id,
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
    const { container, user } = await getRequestContext(request);
    const { id } = await context.params;

    let rawJson: unknown;
    try {
      rawJson = await request.json();
    } catch {
      throw new ValidationError("Body permintaan harus berupa JSON yang valid.");
    }

    const parsed = updateMetadataBodySchema.parse(rawJson);
    const updated = await container.updateHistoryMetadata.execute({
      userId: user.id,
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
    const { container, user } = await getRequestContext(request);
    const { id } = await context.params;

    await container.deleteHistoryItem.execute({
      userId: user.id,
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
