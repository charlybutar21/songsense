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
const REQUEST_TIMEOUT_MS = 25_000;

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

    let response: Response;
    try {
      response = await this.fetchImpl(endpoint, {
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
          generationConfig: {
            temperature: 0.15,
            responseMimeType: "application/json",
            responseSchema: GEMINI_SPEECH_RESPONSE_SCHEMA,
          },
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

    if (!response.ok) {
      await throwMappedAudioError(response);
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

async function throwMappedAudioError(response: Response): Promise<never> {
  const status = response.status;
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
    throw new AiProviderError("Model Gemini audio tidak tersedia untuk API key ini.", {
      status: 404,
      code: "AI_MODEL_NOT_FOUND",
      retryable: true,
    });
  }

  if (status === 401 || status === 403) {
    throw new AiProviderError(
      "Kredensial Gemini API tidak valid atau tidak memiliki izin akses.",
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

  throw new AiProviderError(`Layanan interpretasi audio menolak permintaan (HTTP ${status}).`, {
    status: 502,
    code: "AI_BAD_REQUEST",
    retryable: false,
  });
}

function buildSpeechSystemPrompt(request: SpeechInterpretRequest): string {
  const sourceName = getLanguageDisplayName(request.sourceLang);
  const targetName = getLanguageDisplayName(request.targetLang);

  const directionRule =
    request.directionMode === "two_way"
      ? [
          `Mode DUA ARAH (${sourceName} <-> ${targetName}):`,
          `- Jika pembicara berbicara dalam ${sourceName} (atau bahasa asing lain selain ${targetName}), terjemahkan secara natural dan profesional ke Bahasa ${targetName}.`,
          `- Jika pembicara berbicara dalam Bahasa ${targetName}, terjemahkan secara natural dan profesional ke Bahasa ${sourceName === "Otomatis" ? "Mandarin (Simplified Chinese)" : sourceName}.`,
        ].join("\n")
      : `Mode SATU ARAH: Selalu terjemahkan ucapan dari audio ke dalam Bahasa ${targetName} yang natural, jelas, dan cocok untuk konteks meeting bisnis/teknis.`;

  return [
    "Kamu adalah juru bahasa (simultaneous interpreter) meeting bisnis dan teknis profesional.",
    "Tugasmu: dengarkan segmen audio singkat dari meeting, transkripsikan ucapan aslinya secara akurat, lalu berikan terjemahan yang alami, lugas, dan tepat konteks.",
    "Aturan wajib:",
    "1. Jika audio hanya berisi keheningan, noise latar, batuk, klik keyboard, atau tidak ada ucapan manusia yang bermakna, WAJIB kembalikan isSpeech=false dengan originalText='' dan translatedText=''. JANGAN mengarang ucapan!",
    "2. Jika pembicara berbicara Bahasa Mandarin (zh), tulis originalText dalam aksara Mandarin Sederhana (Simplified Chinese / 汉字) yang akurat, dan pertahankan istilah teknis/bisnis Inggris (seperti API, deadline, server, budget, KPI) sebagaimana diucapkan (code-switching).",
    "3. Isi field 'romanization' dengan Pinyin bernada (contoh: 'Wǒmen míngtiān kāihuì') apabila ucapan asli ATAU hasil terjemahannya berbahasa Mandarin. Jika tidak ada Bahasa Mandarin, isi romanization=null.",
    "4. Gunakan 'detectedLang' berupa kode ISO pendek ('zh', 'id', 'en', 'ja', 'ko').",
    `5. ${directionRule}`,
    "6. Jangan menambahkan penjelasan meta, catatan penerjemah, atau tanda kutip pembungkus. Hindari em dash.",
  ].join("\n");
}

function buildSpeechUserPrompt(request: SpeechInterpretRequest): string {
  if (request.recentContext.length === 0) {
    return "Transkripsikan dan terjemahkan segmen audio meeting berikut ini sesuai aturan sistem.";
  }

  const contextLines = request.recentContext
    .map(
      (turn, idx) =>
        `${idx + 1}. [${turn.detectedLang}] ${turn.originalText} => ${turn.translatedText}`,
    )
    .join("\n");

  return [
    "Konteks beberapa ucapan terakhir dalam meeting ini (hanya sebagai referensi istilah dan alur percakapan, JANGAN diulang di output):",
    "<RECENT_MEETING_CONTEXT>",
    contextLines,
    "</RECENT_MEETING_CONTEXT>",
    "Sekarang transkripsikan dan terjemahkan HANYA audio baru yang dilampirkan ini.",
  ].join("\n");
}
