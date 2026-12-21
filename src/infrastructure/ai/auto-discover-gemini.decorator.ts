import { AiProviderError } from "@/src/domain/errors/domain-error";
import type {
  AiTranslationRequest,
  AiTranslationResult,
  LyricTranslatorPort,
} from "@/src/domain/ports";
import { GeminiTranslatorAdapter } from "@/src/infrastructure/ai/gemini-translator.adapter";

const GEMINI_MODELS_LIST_URL = "https://generativelanguage.googleapis.com/v1beta/models";
const DISCOVERY_TIMEOUT_MS = 6_000;
const EXCLUDED_MODEL_PATTERN =
  /(embedding|imagen|veo|tts|audio|live|robotics|computer-use|aqa|bison|gecko|learnlm|deep-research|image)/i;

interface GeminiModelEntry {
  readonly name?: string;
  readonly supportedGenerationMethods?: readonly string[];
}

/**
 * Queries Gemini's ListModels endpoint for models authorized under the configured API key
 * and ranks text-generation Flash models first for low latency and high free-tier quota.
 */
export async function discoverGeminiModels(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<readonly string[]> {
  if (!apiKey.trim()) return [];

  try {
    const response = await fetchImpl(GEMINI_MODELS_LIST_URL, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "x-goog-api-key": apiKey,
      },
      signal: AbortSignal.timeout(DISCOVERY_TIMEOUT_MS),
    });

    if (!response.ok) return [];

    const payload = (await response.json()) as { models?: readonly GeminiModelEntry[] };
    const models = payload.models ?? [];

    const eligible = models
      .filter((entry) => {
        const id = stripModelPrefix(entry.name ?? "");
        const methods = entry.supportedGenerationMethods ?? [];
        return (
          id.startsWith("gemini-") &&
          methods.includes("generateContent") &&
          !EXCLUDED_MODEL_PATTERN.test(id)
        );
      })
      .map((entry) => stripModelPrefix(entry.name ?? ""));

    return Array.from(new Set(eligible)).sort(compareModelPriority);
  } catch {
    return [];
  }
}

/**
 * Decorator that falls back to live Gemini model discovery when configured model IDs
 * return HTTP 404 (deprecated or unavailable for new API keys) or HTTP 429 (quota).
 */
export class AutoDiscoverGeminiFallbackDecorator implements LyricTranslatorPort {
  constructor(
    private readonly inner: LyricTranslatorPort,
    private readonly apiKey: string,
    private readonly alreadyTriedModels: readonly string[],
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  public async translate(request: AiTranslationRequest): Promise<AiTranslationResult> {
    try {
      return await this.inner.translate(request);
    } catch (error) {
      if (!(error instanceof AiProviderError) || !error.retryable) {
        throw error;
      }

      const discovered = await discoverGeminiModels(this.apiKey, this.fetchImpl);
      const tried = new Set(this.alreadyTriedModels.map((m) => m.toLowerCase()));
      const candidates = discovered.filter((model) => !tried.has(model.toLowerCase())).slice(0, 3);

      let lastError: unknown = error;
      for (const candidate of candidates) {
        try {
          const adapter = new GeminiTranslatorAdapter(this.apiKey, candidate, this.fetchImpl);
          return await adapter.translate(request);
        } catch (candidateError) {
          lastError = candidateError;
          if (!(candidateError instanceof AiProviderError) || !candidateError.retryable) {
            throw candidateError;
          }
        }
      }

      throw lastError;
    }
  }
}

function stripModelPrefix(name: string): string {
  return name.replace(/^models\//, "").trim();
}

function scoreModel(id: string): number {
  let score = 0;
  if (id === "gemini-flash-latest") score += 1000;
  if (id === "gemini-flash-lite-latest") score += 900;
  if (/flash/i.test(id)) score += 500;
  if (/lite/i.test(id)) score -= 40;
  if (/exp|preview/i.test(id)) score -= 80;
  if (/pro/i.test(id)) score += 100;

  const versionMatch = id.match(/^gemini-(\d+)(?:\.(\d+))?/i);
  if (versionMatch) {
    const major = Number.parseInt(versionMatch[1] ?? "0", 10);
    const minor = Number.parseInt(versionMatch[2] ?? "0", 10);
    score += major * 50 + minor * 5;
  }

  return score;
}

function compareModelPriority(a: string, b: string): number {
  return scoreModel(b) - scoreModel(a);
}
