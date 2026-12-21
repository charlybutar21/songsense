import { describe, expect, it, vi } from "vitest";
import {
  FallbackSpeechInterpreterDecorator,
  GeminiSpeechInterpreterAdapter,
} from "@/src/infrastructure/ai/gemini-speech-interpreter.adapter";

const SAMPLE_REQUEST = {
  audioBase64: "UklGRiQAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQAAAAA=",
  mimeType: "audio/wav",
  sourceLang: "zh" as const,
  targetLang: "id" as const,
  directionMode: "two_way" as const,
  recentContext: [
    {
      detectedLang: "zh",
      originalText: "大家好",
      translatedText: "Halo semuanya",
    },
  ],
};

describe("GeminiSpeechInterpreterAdapter", () => {
  it("sends inlineData audio/wav with rolling context and parses Mandarin + Pinyin + Indonesian translation", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      isSpeech: true,
                      detectedLang: "zh-CN",
                      originalText: "我们需要在本周五之前完成 API 集成。",
                      romanization: "Wǒmen xūyào zài běn zhōuwǔ zhīqián wánchéng API jíchéng.",
                      translatedText: "Kita perlu menyelesaikan integrasi API sebelum Jumat ini.",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const adapter = new GeminiSpeechInterpreterAdapter("test-key", "gemini-flash-latest", mockFetch);
    const result = await adapter.interpret(SAMPLE_REQUEST);

    expect(result.isSpeech).toBe(true);
    expect(result.detectedLang).toBe("zh");
    expect(result.originalText).toBe("我们需要在本周五之前完成 API 集成。");
    expect(result.romanization).toContain("zhōuwǔ");
    expect(result.translatedText).toBe("Kita perlu menyelesaikan integrasi API sebelum Jumat ini.");
    expect(result.modelUsed).toBe("gemini-flash-latest");

    const [, init] = mockFetch.mock.calls[0]!;
    const body = JSON.parse(String(init?.body)) as {
      contents: Array<{ parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> }>;
      generationConfig?: { thinkingConfig?: { thinkingBudget?: number } };
    };
    const parts = body.contents[0]?.parts ?? [];
    expect(parts[0]?.text).toContain("Halo semuanya");
    expect(parts[1]?.inlineData?.mimeType).toBe("audio/wav");
    expect(parts[1]?.inlineData?.data).toBe(SAMPLE_REQUEST.audioBase64);
    expect(body.generationConfig?.thinkingConfig?.thinkingBudget).toBe(0);
  });

  it("retries without thinkingConfig if Gemini rejects thinking parameter with HTTP 400", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "thinkingBudget is not supported" } }), {
          status: 400,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        isSpeech: true,
                        detectedLang: "id",
                        originalText: "Terima kasih banyak",
                        romanization: "Fēicháng gǎnxiè",
                        translatedText: "非常感谢",
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        ),
      );

    const adapter = new GeminiSpeechInterpreterAdapter("test-key", "gemini-2.5-flash-lite", mockFetch);
    const result = await adapter.interpret({
      ...SAMPLE_REQUEST,
      sourceLang: "id",
      targetLang: "zh",
      directionMode: "one_way",
    });

    expect(mockFetch).toHaveBeenCalledTimes(2);
    const secondBody = JSON.parse(String(mockFetch.mock.calls[1]?.[1]?.body)) as {
      generationConfig?: { thinkingConfig?: unknown };
    };
    expect(secondBody.generationConfig?.thinkingConfig).toBeUndefined();
    expect(result.translatedText).toBe("非常感谢");
    expect(result.romanization).toBe("Fēicháng gǎnxiè");
  });

  it("maps Gemini HTTP 400 API_KEY_INVALID to a clear non-retryable auth error without retrying", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: 400,
            message: "API key not valid. Please pass a valid API key.",
            details: [{ reason: "API_KEY_INVALID" }],
          },
        }),
        { status: 400 },
      ),
    );

    const adapter = new GeminiSpeechInterpreterAdapter("bad-key", "gemini-2.5-flash-lite", mockFetch);
    await expect(adapter.interpret(SAMPLE_REQUEST)).rejects.toMatchObject({
      code: "AI_AUTH_ERROR",
      retryable: false,
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("translates fast plain-text utterances without inlineData audio for sub-second Live Translate", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      isSpeech: true,
                      detectedLang: "zh",
                      originalText: "我们明天上午十点开会。",
                      romanization: "Wǒmen míngtiān shàngwǔ shí diǎn kāihuì.",
                      translatedText: "Besok pagi jam sepuluh kita rapat.",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const adapter = new GeminiSpeechInterpreterAdapter("test-key", "gemini-2.5-flash", mockFetch);
    const result = await adapter.translateText({
      transcriptText: "我们明天上午十点开会",
      detectedLang: "zh",
      sourceLang: "zh",
      targetLang: "id",
      directionMode: "one_way",
      recentContext: [],
    });

    expect(result.isSpeech).toBe(true);
    expect(result.translatedText).toBe("Besok pagi jam sepuluh kita rapat.");
    expect(result.romanization).toContain("míngtiān");

    const [, init] = mockFetch.mock.calls[0]!;
    const body = JSON.parse(String(init?.body)) as {
      contents: Array<{ parts: Array<{ text?: string; inlineData?: unknown }> }>;
    };
    expect(body.contents[0]?.parts).toHaveLength(1);
    expect(body.contents[0]?.parts[0]?.inlineData).toBeUndefined();
    expect(body.contents[0]?.parts[0]?.text).toContain("我们明天上午十点开会");
  });

  it("returns isSpeech=false when Gemini reports silence or background noise", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      isSpeech: false,
                      detectedLang: "unknown",
                      originalText: "",
                      romanization: null,
                      translatedText: "",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const adapter = new GeminiSpeechInterpreterAdapter("test-key", "gemini-flash-latest", mockFetch);
    const result = await adapter.interpret(SAMPLE_REQUEST);

    expect(result.isSpeech).toBe(false);
    expect(result.originalText).toBe("");
    expect(result.translatedText).toBe("");
  });

  it("falls back to secondary model when primary hits HTTP 429 quota", async () => {
    const primaryFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("quota exceeded", { status: 429 }),
    );
    const fallbackFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      isSpeech: true,
                      detectedLang: "zh",
                      originalText: "没问题",
                      romanization: "Méi wèntí",
                      translatedText: "Tidak masalah",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const decorator = new FallbackSpeechInterpreterDecorator(
      new GeminiSpeechInterpreterAdapter("key", "gemini-flash-latest", primaryFetch),
      new GeminiSpeechInterpreterAdapter("key", "gemini-flash-lite-latest", fallbackFetch),
      "key",
      ["gemini-flash-latest", "gemini-flash-lite-latest"],
    );

    const result = await decorator.interpret(SAMPLE_REQUEST);
    expect(result.translatedText).toBe("Tidak masalah");
    expect(result.modelUsed).toBe("gemini-flash-lite-latest");
  });
});
