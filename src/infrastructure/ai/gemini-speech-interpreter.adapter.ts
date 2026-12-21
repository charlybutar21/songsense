import { z } from "zod";
import { getLanguageDisplayName } from "@/src/domain/entities/meeting";
import { AiProviderError } from "@/src/domain/errors/domain-error";
import type {
  SpeechInterpreterPort,
  SpeechInterpretRequest,
  SpeechInterpretResult,
} from "@/src/domain/ports";
import { discoverGeminiModels } from "@/src/infrastructure/ai/auto-discover-gemini.decorator";

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const REQUEST_TIMEOUT_MS = 12_000;
const MAX_SPEECH_OUTPUT_TOKENS = 320;

const speechPayloadSchema = z.object({
  isSpeech: z.boolean(),
  detectedLang: z.string().default("unknown"),
  originalText: z.string().default(""),
  romanization: z.string().nullable().optional(),
  translatedText: z.string().default(""),
});

const GEMINI_SPEECH_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    isSpeech: { type: "BOOLEAN" },
    detectedLang: { type: "STRING" },
    originalText: { type: "STRING" },
    romanization: { type: "STRING", nullable: true },
    translatedText: { type: "STRING" },
  },
  required: ["isSpeech", "detectedLang", "originalText", "translatedText"],
} as const;

export class GeminiSpeechInterpreterAdapter implements SpeechInterpreterPort {
  constructor(
    private readonly apiKey: string,
    private readonly modelName: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  public async interpret(request: SpeechInterpretRequest): Promise<SpeechInterpretResult> {
    if (!this.apiKey || this.apiKey.trim().length === 0) {
      throw new AiProviderError(
        "GEMINI_API_KEY belum dikonfigurasi di server. Silakan atur secret terlebih dahulu.",
        { status: 503, code: "AI_NOT_CONFIGURED", retryable: false },
      );
    }

    const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(this.modelName)}:generateContent`;
    const systemInstruction = buildSpeechSystemPrompt(request);
    const userPrompt = buildSpeechUserPrompt(request);
    const thinkingConfig = buildThinkingConfig(this.modelName);

    let response = await this.sendGenerateContentRequest(
      endpoint,
      systemInstruction,
      userPrompt,
      request,
      thinkingConfig,
    );

    // If a model rejects thinkingConfig with HTTP 400 (and not an invalid API key), retry once without it.
    if (response.status === 400 && thinkingConfig) {
      const errorPreview = await response.clone().text().catch(() => "");
      if (!isInvalidApiKeyText(errorPreview)) {
        response = await this.sendGenerateContentRequest(
          endpoint,
          systemInstruction,
          userPrompt,
          request,
          undefined,
        );
      }
    }

    if (!response.ok) {
      await throwMappedAudioError(response, this.modelName);
    }

    const body = (await response.json()) as {
      candidates?: Array<{
        finishReason?: string;
        content?: { parts?: Array<{ text?: string }> };
      }>;
      promptFeedback?: { blockReason?: string };
    };

    const blockReason = body.promptFeedback?.blockReason;
    if (blockReason) {
      throw new AiProviderError(
        `Segmen audio tidak dapat diproses oleh kebijakan konten model (${blockReason}).`,
        { status: 422, code: "AI_CONTENT_BLOCKED", retryable: false },
      );
    }

    const candidate = body.candidates?.[0];
    const rawText = candidate?.content?.parts?.map((part) => part.text ?? "").join("").trim();
    if (!rawText) {
      throw new AiProviderError("Model mengembalikan respons audio kosong.", {
        status: 502,
        code: "AI_EMPTY_RESPONSE",
        retryable: true,
      });
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      throw new AiProviderError("Format respons interpretasi suara tidak valid.", {
        status: 502,
        code: "AI_MALFORMED_JSON",
        retryable: true,
      });
    }

    const validated = speechPayloadSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new AiProviderError("Struktur hasil interpretasi suara tidak lengkap.", {
        status: 502,
        code: "AI_SCHEMA_MISMATCH",
        retryable: true,
      });
    }

    const originalText = validated.data.originalText.trim();
    const translatedText = validated.data.translatedText.trim();
    const romanization = validated.data.romanization?.trim() || null;

    if (!validated.data.isSpeech || originalText.length === 0 || translatedText.length === 0) {
      return {
        isSpeech: false,
        detectedLang: validated.data.detectedLang.trim().toLowerCase() || "unknown",
        originalText: "",
        romanization: null,
        translatedText: "",
        modelUsed: this.modelName,
      };
    }

    return {
      isSpeech: true,
      detectedLang: normalizeDetectedLang(validated.data.detectedLang),
      originalText,
      romanization,
      translatedText,
      modelUsed: this.modelName,
    };
  }

  private async sendGenerateContentRequest(
    endpoint: string,
    systemInstruction: string,
    userPrompt: string,
    request: SpeechInterpretRequest,
    thinkingConfig?: Record<string, unknown>,
  ): Promise<Response> {
    const generationConfig: Record<string, unknown> = {
      temperature: 0.1,
      maxOutputTokens: MAX_SPEECH_OUTPUT_TOKENS,
      responseMimeType: "application/json",
      responseSchema: GEMINI_SPEECH_RESPONSE_SCHEMA,
    };
    if (thinkingConfig) {
      generationConfig.thinkingConfig = thinkingConfig;
    }

    try {
      return await this.fetchImpl(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": this.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemInstruction }],
          },
          contents: [
            {
              role: "user",
              parts: [
                { text: userPrompt },
                {
                  inlineData: {
                    mimeType: request.mimeType,
                    data: request.audioBase64,
                  },
                },
              ],
            },
          ],
          generationConfig,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      const isAbort = error instanceof Error && error.name === "TimeoutError";
      throw new AiProviderError(
        isAbort
          ? "Waktu tunggu layanan Gemini Audio habis. Silakan coba lagi."
          : "Gagal terhubung ke layanan Gemini API.",
        { status: 504, code: "AI_NETWORK_ERROR", retryable: true },
      );
    }
  }
}

export class FallbackSpeechInterpreterDecorator implements SpeechInterpreterPort {
  constructor(
    private readonly primary: SpeechInterpreterPort,
    private readonly fallback: SpeechInterpreterPort,
    private readonly apiKey: string,
    private readonly alreadyTriedModels: readonly string[],
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  public async interpret(request: SpeechInterpretRequest): Promise<SpeechInterpretResult> {
    let lastError: unknown;

    try {
      return await this.primary.interpret(request);
    } catch (error) {
      if (!(error instanceof AiProviderError) || !error.retryable) {
        throw error;
      }
      lastError = error;
    }

    try {
      return await this.fallback.interpret(request);
    } catch (error) {
      if (!(error instanceof AiProviderError) || !error.retryable) {
        throw error;
      }
      lastError = error;
    }

    const discovered = await discoverGeminiModels(this.apiKey, this.fetchImpl);
    const tried = new Set(this.alreadyTriedModels.map((m) => m.toLowerCase()));
    const candidates = discovered.filter((model) => !tried.has(model.toLowerCase())).slice(0, 3);

    for (const candidate of candidates) {
      try {
        const adapter = new GeminiSpeechInterpreterAdapter(this.apiKey, candidate, this.fetchImpl);
        return await adapter.interpret(request);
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

function normalizeDetectedLang(raw: string): string {
  const lowered = raw.trim().toLowerCase();
  if (lowered.startsWith("zh") || lowered.includes("chinese") || lowered.includes("mandarin")) {
    return "zh";
  }
  if (lowered.startsWith("id") || lowered.includes("indonesian")) {
    return "id";
  }
  if (lowered.startsWith("en") || lowered.includes("english")) {
    return "en";
  }
  if (lowered.startsWith("ja") || lowered.includes("japanese")) {
    return "ja";
  }
  if (lowered.startsWith("ko") || lowered.includes("korean")) {
    return "ko";
  }
  return lowered || "unknown";
}

function isInvalidApiKeyText(raw: string): boolean {
  return /api[_ ]?key[_ ]?not[_ ]?valid|api_key_invalid|invalid api key/i.test(raw);
}

async function extractUpstreamErrorMessage(response: Response): Promise<string> {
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

async function throwMappedAudioError(response: Response, modelName: string): Promise<never> {
  const status = response.status;
  const upstreamMessage = await extractUpstreamErrorMessage(response);

  if (status === 429) {
    throw new AiProviderError(
      "Kuota gratis Gemini API sedang padat. Sistem akan mencoba kembali sebentar lagi.",
      {
        status: 429,
        code: "AI_QUOTA_EXCEEDED",
        retryable: true,
        retryAfterSeconds: 20,
      },
    );
  }

  if (status === 404) {
    throw new AiProviderError(`Model Gemini audio (${modelName}) tidak tersedia untuk API key ini.`, {
      status: 404,
      code: "AI_MODEL_NOT_FOUND",
      retryable: true,
    });
  }

  if (status === 401 || status === 403 || isInvalidApiKeyText(upstreamMessage)) {
    throw new AiProviderError(
      "GEMINI_API_KEY tidak valid atau belum memiliki izin. Pastikan Anda memakai API key dari Google AI Studio (aistudio.google.com/apikey) yang diawali 'AIza...'.",
      {
        status: 502,
        code: "AI_AUTH_ERROR",
        retryable: false,
      },
    );
  }

  if (status >= 500) {
    throw new AiProviderError("Server Gemini API sedang mengalami gangguan sementara.", {
      status: 503,
      code: "AI_UPSTREAM_UNAVAILABLE",
      retryable: true,
    });
  }

  const safeDetail = upstreamMessage
    ? `Layanan interpretasi audio (${modelName}) menolak permintaan (HTTP ${status}): ${upstreamMessage}`
    : `Layanan interpretasi audio (${modelName}) menolak permintaan (HTTP ${status}).`;

  throw new AiProviderError(safeDetail, {
    status: 502,
    code: "AI_BAD_REQUEST",
    retryable: status === 400,
  });
}

function buildThinkingConfig(modelName: string): Record<string, unknown> | undefined {
  const lowered = modelName.toLowerCase();
  if (/gemini-3/i.test(lowered)) {
    return { thinkingLevel: "MINIMAL" };
  }
  if (/gemini-2\.5|flash-latest|flash-lite-latest/i.test(lowered)) {
    return { thinkingBudget: 0 };
  }
  return undefined;
}

function buildSpeechSystemPrompt(request: SpeechInterpretRequest): string {
  const sourceName = getLanguageDisplayName(request.sourceLang);
  const targetName = getLanguageDisplayName(request.targetLang);
  const involvesMandarin = request.sourceLang === "zh" || request.targetLang === "zh";

  const directionRule =
    request.directionMode === "two_way"
      ? `TWO-WAY (${sourceName} <-> ${targetName}): If speaker speaks ${sourceName}, translate naturally to ${targetName}. If speaker speaks ${targetName}, translate naturally to ${sourceName}.`
      : `ONE-WAY (${sourceName} -> ${targetName}): Transcribe the ${sourceName} speech and translate naturally to ${targetName}.`;

  return [
    "You are a fast, accurate simultaneous speech interpreter.",
    "Listen to the short audio clip, transcribe original speech accurately, and translate naturally.",
    "Rules:",
    "1. If audio is silence, noise, coughs, or has no intelligible speech, return isSpeech=false, originalText='', translatedText=''. Never hallucinate.",
    "2. Keep technical/brand terms (API, KPI, deadline, server, etc.) natural as spoken.",
    involvesMandarin
      ? "3. For Mandarin (zh), use Simplified Chinese (汉字) and fill 'romanization' with tone-marked Pinyin (e.g. 'Wǒmen míngtiān kāihuì') whenever originalText OR translatedText is Mandarin; otherwise romanization=null."
      : "3. Set romanization=null.",
    "4. Set 'detectedLang' to short ISO code ('zh', 'id', or 'en').",
    `5. ${directionRule}`,
    "6. Output JSON only, no notes or quotes.",
  ].join("\n");
}

function buildSpeechUserPrompt(request: SpeechInterpretRequest): string {
  if (request.recentContext.length === 0) {
    return "Transcribe and translate this audio.";
  }

  const contextLines = request.recentContext
    .map((turn, idx) => `${idx + 1}. [${turn.detectedLang}] ${turn.originalText} => ${turn.translatedText}`)
    .join("\n");

  return [
    "Recent context (reference only, DO NOT repeat):",
    "<CONTEXT>",
    contextLines,
    "</CONTEXT>",
    "Transcribe and translate ONLY the new attached audio.",
  ].join("\n");
}
