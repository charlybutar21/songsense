import { AiProviderError } from "@/src/domain/errors/domain-error";
import { logStructured } from "@/src/infrastructure/http/logger";

export const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

const TRANSIENT_RETRY_STATUSES = new Set([500, 502, 503, 504]);
const DEFAULT_BACKOFF_MS = 1_100;

export function buildThinkingConfig(modelName: string): Record<string, unknown> | undefined {
  const lowered = modelName.toLowerCase();
  if (/gemini-3/i.test(lowered)) {
    return { thinkingLevel: "MINIMAL" };
  }
  if (/gemini-2\.5|flash-latest|flash-lite-latest/i.test(lowered)) {
    return { thinkingBudget: 0 };
  }
  return undefined;
}

export function isInvalidApiKeyText(raw: string): boolean {
  return /api[_ ]?key[_ ]?not[_ ]?valid|api_key_invalid|invalid api key/i.test(raw);
}

export async function extractUpstreamErrorMessage(response: Response): Promise<string> {
  try {
    const raw = await response.text();
    if (!raw) return "";
    try {
      const parsed = JSON.parse(raw) as {
        error?: { message?: string; status?: string; details?: Array<{ reason?: string }> };
      };
      const reason = parsed.error?.details?.find((d) => d.reason)?.reason;
      const msg = parsed.error?.message?.trim() ?? "";
      return [reason, msg].filter(Boolean).join(": ").slice(0, 200);
    } catch {
      return raw.trim().slice(0, 200);
    }
  } catch {
    return "";
  }
}

export interface GeminiPostOptions {
  readonly apiKey: string;
  readonly modelName: string;
  readonly payload: Record<string, unknown>;
  readonly timeoutMs: number;
  readonly fetchImpl: typeof fetch;
  readonly contextLabel: string;
  readonly maxTransientRetries?: number;
  readonly retryDelayMs?: number;
}

/**
 * Shared resilient HTTP helper for Gemini generateContent endpoints.
 * Automatically retries transient 5xx high-demand spikes with short backoff,
 * and safely retries once without thinkingConfig if a model rejects it with HTTP 400.
 */
export async function postGeminiGenerateContent(options: GeminiPostOptions): Promise<Response> {
  const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(options.modelName)}:generateContent`;
  const maxRetries = options.maxTransientRetries ?? 1;
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_BACKOFF_MS;
  const startedAt = Date.now();

  const sendOnce = async (bodyPayload: Record<string, unknown>): Promise<Response> => {
    try {
      return await options.fetchImpl(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": options.apiKey,
        },
        body: JSON.stringify(bodyPayload),
        signal: AbortSignal.timeout(options.timeoutMs),
      });
    } catch (error) {
      const isAbort = error instanceof Error && error.name === "TimeoutError";
      throw new AiProviderError(
        isAbort
          ? "Gemini API timed out. Please try again."
          : "Unable to connect to Gemini API. Please check network status and try again.",
        { status: 504, code: "AI_NETWORK_ERROR", retryable: true },
      );
    }
  };

  let activePayload = options.payload;
  let response = await sendOnce(activePayload);

  // If a model rejects thinkingConfig with HTTP 400 (and not an invalid key), retry once without it.
  const genCfg = activePayload.generationConfig as Record<string, unknown> | undefined;
  if (response.status === 400 && genCfg && "thinkingConfig" in genCfg) {
    const preview = await response.clone().text().catch(() => "");
    if (!isInvalidApiKeyText(preview)) {
      logStructured("warn", "Gemini 400 with thinkingConfig; retrying without thinkingConfig", {
        model: options.modelName,
        context: options.contextLabel,
        elapsedMs: Date.now() - startedAt,
      });
      const { thinkingConfig: _omitted, ...restConfig } = genCfg;
      activePayload = { ...activePayload, generationConfig: restConfig };
      response = await sendOnce(activePayload);
    }
  }

  // Short backoff retry on transient 503/5xx high-demand spikes.
  let attempt = 0;
  while (TRANSIENT_RETRY_STATUSES.has(response.status) && attempt < maxRetries) {
    attempt += 1;
    logStructured("warn", "Gemini transient 5xx; retrying after short backoff", {
      model: options.modelName,
      context: options.contextLabel,
      status: response.status,
      attempt,
    });
    if (retryDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs * attempt));
    }
    response = await sendOnce(activePayload);
  }

  return response;
}

export async function throwMappedGeminiError(
  response: Response,
  modelName: string,
  options?: { readonly retryable400?: boolean },
): Promise<never> {
  const status = response.status;
  const upstreamMessage = await extractUpstreamErrorMessage(response);

  if (status === 429) {
    throw new AiProviderError(
      "Gemini API free-tier quota is busy right now. Please wait a moment and try again.",
      {
        status: 429,
        code: "AI_QUOTA_EXCEEDED",
        retryable: true,
        retryAfterSeconds: 20,
      },
    );
  }

  if (status === 404) {
    throw new AiProviderError(`Gemini model (${modelName}) is unavailable for this API key.`, {
      status: 404,
      code: "AI_MODEL_NOT_FOUND",
      retryable: true,
    });
  }

  if (status === 401 || status === 403 || isInvalidApiKeyText(upstreamMessage)) {
    throw new AiProviderError(
      "GEMINI_API_KEY is invalid or lacks permission. Please verify your Google AI Studio API key.",
      {
        status: 502,
        code: "AI_AUTH_ERROR",
        retryable: false,
      },
    );
  }

  if (status >= 500) {
    throw new AiProviderError(
      "Google Gemini API is temporarily experiencing high demand (HTTP 503). Please try again in a few seconds.",
      {
        status: 503,
        code: "AI_UPSTREAM_UNAVAILABLE",
        retryable: true,
      },
    );
  }

  const detail = upstreamMessage
    ? `Gemini (${modelName}) rejected the request (HTTP ${status}): ${upstreamMessage}`
    : `Gemini (${modelName}) rejected the request (HTTP ${status}).`;

  throw new AiProviderError(detail, {
    status: 502,
    code: "AI_BAD_REQUEST",
    retryable: Boolean(options?.retryable400 && status === 400),
  });
}
