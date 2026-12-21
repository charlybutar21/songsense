import { z } from "zod";
import { getLanguageDisplayName } from "@/src/domain/entities/meeting";
import { AiProviderError } from "@/src/domain/errors/domain-error";
import type {
  SpeechInterpreterPort,
  SpeechInterpretRequest,
  SpeechInterpretResult,
  TextUtteranceTranslateRequest,
} from "@/src/domain/ports";
import { discoverGeminiModels } from "@/src/infrastructure/ai/auto-discover-gemini.decorator";
import {
  buildThinkingConfig,
  postGeminiGenerateContent,
  throwMappedGeminiError,
} from "@/src/infrastructure/ai/gemini-http";

const AUDIO_REQUEST_TIMEOUT_MS = 20_000;
const TEXT_REQUEST_TIMEOUT_MS = 10_000;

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
    private readonly retryDelayMs = 800,
  ) {}

  public async interpret(request: SpeechInterpretRequest): Promise<SpeechInterpretResult> {
    if (!this.apiKey || this.apiKey.trim().length === 0) {
      throw new AiProviderError("GEMINI_API_KEY is not configured on the server.", {
        status: 503,
        code: "AI_NOT_CONFIGURED",
        retryable: false,
      });
    }

    return this.executeStructuredRequest({
      systemInstruction: buildSpeechSystemPrompt(request),
      parts: [
        { text: buildSpeechUserPrompt(request) },
        { inlineData: { mimeType: request.mimeType, data: request.audioBase64 } },
      ],
      timeoutMs: AUDIO_REQUEST_TIMEOUT_MS,
      mode: "audio",
    });
  }

  public async translateText(
    request: TextUtteranceTranslateRequest,
  ): Promise<SpeechInterpretResult> {
    if (!this.apiKey || this.apiKey.trim().length === 0) {
      throw new AiProviderError("GEMINI_API_KEY is not configured on the server.", {
        status: 503,
        code: "AI_NOT_CONFIGURED",
        retryable: false,
      });
    }

    const cleanedTranscript = request.transcriptText.trim();
    if (!cleanedTranscript) {
      return {
        isSpeech: false,
        detectedLang: request.detectedLang ?? request.sourceLang,
        originalText: "",
        romanization: null,
        translatedText: "",
        modelUsed: this.modelName,
      };
    }

    const result = await this.executeStructuredRequest({
      systemInstruction: buildTextTranslateSystemPrompt(request),
      parts: [{ text: buildTextTranslateUserPrompt(request, cleanedTranscript) }],
      timeoutMs: TEXT_REQUEST_TIMEOUT_MS,
      mode: "text",
    });

    if (!result.isSpeech) {
      return result;
    }

    return {
      ...result,
      originalText: result.originalText || cleanedTranscript,
      detectedLang:
        result.detectedLang !== "unknown"
          ? result.detectedLang
          : normalizeDetectedLang(request.detectedLang ?? request.sourceLang),
    };
  }

  private async executeStructuredRequest(params: {
    readonly systemInstruction: string;
    readonly parts: readonly Record<string, unknown>[];
    readonly timeoutMs: number;
    readonly mode: "audio" | "text";
  }): Promise<SpeechInterpretResult> {
    const thinkingConfig = buildThinkingConfig(this.modelName);
    const generationConfig: Record<string, unknown> = {
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: GEMINI_SPEECH_RESPONSE_SCHEMA,
      ...(thinkingConfig ? { thinkingConfig } : {}),
    };

    const response = await postGeminiGenerateContent({
      apiKey: this.apiKey,
      modelName: this.modelName,
      timeoutMs: params.timeoutMs,
      fetchImpl: this.fetchImpl,
      contextLabel: `live_${params.mode}`,
      retryDelayMs: this.retryDelayMs,
      payload: {
        systemInstruction: { parts: [{ text: params.systemInstruction }] },
        contents: [{ role: "user", parts: params.parts }],
        generationConfig,
      },
    });

    if (!response.ok) {
      await throwMappedGeminiError(response, this.modelName, { retryable400: true });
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
      throw new AiProviderError(`Audio segment blocked by model policy (${blockReason}).`, {
        status: 422,
        code: "AI_CONTENT_BLOCKED",
        retryable: false,
      });
    }

    const candidate = body.candidates?.[0];
    const rawText = candidate?.content?.parts?.map((part) => part.text ?? "").join("").trim();
    if (!rawText) {
      throw new AiProviderError("The model returned an empty response.", {
        status: 502,
        code: "AI_EMPTY_RESPONSE",
        retryable: true,
      });
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      throw new AiProviderError("Invalid speech translation response format.", {
        status: 502,
        code: "AI_MALFORMED_JSON",
        retryable: true,
      });
    }

    const validated = speechPayloadSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new AiProviderError("Incomplete speech translation response structure.", {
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
    return this.executeWithFallback((port) => port.interpret(request));
  }

  public async translateText(
    request: TextUtteranceTranslateRequest,
  ): Promise<SpeechInterpretResult> {
    return this.executeWithFallback((port) =>
      port.translateText ? port.translateText(request) : Promise.reject(new Error("Unsupported")),
    );
  }

  private async executeWithFallback(
    invoke: (port: SpeechInterpreterPort) => Promise<SpeechInterpretResult>,
  ): Promise<SpeechInterpretResult> {
    let lastError: unknown;

    for (const adapter of [this.primary, this.fallback]) {
      try {
        return await invoke(adapter);
      } catch (error) {
        if (!(error instanceof AiProviderError) || !error.retryable) {
          throw error;
        }
        lastError = error;
      }
    }

    const discovered = await discoverGeminiModels(this.apiKey, this.fetchImpl);
    const tried = new Set(this.alreadyTriedModels.map((m) => m.toLowerCase()));
    const candidates = discovered.filter((model) => !tried.has(model.toLowerCase())).slice(0, 1);

    for (const candidate of candidates) {
      try {
        const adapter = new GeminiSpeechInterpreterAdapter(this.apiKey, candidate, this.fetchImpl);
        return await invoke(adapter);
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
  return lowered || "unknown";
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

function buildTextTranslateSystemPrompt(request: TextUtteranceTranslateRequest): string {
  const sourceName = getLanguageDisplayName(request.sourceLang);
  const targetName = getLanguageDisplayName(request.targetLang);
  const involvesMandarin = request.sourceLang === "zh" || request.targetLang === "zh";

  const directionRule =
    request.directionMode === "two_way"
      ? `TWO-WAY (${sourceName} <-> ${targetName}): If input is ${sourceName}, translate naturally to ${targetName}. If input is ${targetName}, translate naturally to ${sourceName}.`
      : `ONE-WAY (${sourceName} -> ${targetName}): Translate the ${sourceName} input naturally to ${targetName}.`;

  return [
    "You are a fast, accurate real-time speech translator.",
    "Fix obvious ASR punctuation/spacing errors in originalText if needed, and translate naturally.",
    "Rules:",
    "1. Always set isSpeech=true unless input is empty or meaningless filler noise.",
    "2. Keep technical/brand terms (API, KPI, deadline, server, etc.) natural.",
    involvesMandarin
      ? "3. For Mandarin (zh), use Simplified Chinese (汉字) and fill 'romanization' with tone-marked Pinyin whenever originalText OR translatedText is Mandarin; otherwise romanization=null."
      : "3. Set romanization=null.",
    "4. Set 'detectedLang' to short ISO code ('zh', 'id', or 'en').",
    `5. ${directionRule}`,
    "6. Output JSON only, no notes or quotes.",
  ].join("\n");
}

function buildTextTranslateUserPrompt(
  request: TextUtteranceTranslateRequest,
  transcriptText: string,
): string {
  if (request.recentContext.length === 0) {
    return `Utterance to translate:\n${transcriptText}`;
  }

  const contextLines = request.recentContext
    .map((turn, idx) => `${idx + 1}. [${turn.detectedLang}] ${turn.originalText} => ${turn.translatedText}`)
    .join("\n");

  return [
    "Recent context (reference only, DO NOT repeat):",
    "<CONTEXT>",
    contextLines,
    "</CONTEXT>",
    `New utterance to translate:\n${transcriptText}`,
  ].join("\n");
}
