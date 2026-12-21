import { describe, expect, it, vi } from "vitest";
import { AiProviderError } from "@/src/domain/errors/domain-error";
import { NormalizedLyrics } from "@/src/domain/value-objects/normalized-lyrics";
import { AutoDiscoverGeminiFallbackDecorator } from "@/src/infrastructure/ai/auto-discover-gemini.decorator";
import { GeminiTranslatorAdapter } from "@/src/infrastructure/ai/gemini-translator.adapter";

describe("GeminiTranslatorAdapter contract", () => {
  it("parses valid structured JSON output from Gemini API", async () => {
    const lyrics = await NormalizedLyrics.create(
      "Is this the real life?\nIs this just fantasy?",
    );

    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: "STOP",
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      detectedTitle: "Bohemian Rhapsody",
                      detectedArtist: "Queen",
                      detectionConfidence: "high",
                      lines: [
                        { lineNo: 1, translation: "Apakah ini kehidupan nyata?" },
                        { lineNo: 2, translation: "Ataukah ini sekadar khayalan?" },
                      ],
                      songMeaning: {
                        summary: "Renungan dramatis tentang rasa bersalah dan kegelisahan batin.",
                        themes: ["Eksistensi", "Penyesalan"],
                        emotionalTone: "Dramatis",
                      },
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

    const adapter = new GeminiTranslatorAdapter("test-key", "gemini-2.5-flash", mockFetch);
    const result = await adapter.translate({
      lyrics,
      targetLang: "id",
      lookupCandidates: [{ title: "Bohemian Rhapsody", artist: "Queen", source: "lrclib" }],
    });

    expect(result.detectedTitle).toBe("Bohemian Rhapsody");
    expect(result.detectedArtist).toBe("Queen");
    expect(result.detectionConfidence).toBe("high");
    expect(result.lines).toHaveLength(2);
    expect(result.modelUsed).toBe("gemini-2.5-flash");
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("maps HTTP 429 to retryable AiProviderError so FallbackDecorator can switch models", async () => {
    const lyrics = await NormalizedLyrics.create("Line one\nLine two");
    const mockFetch = vi.fn().mockResolvedValue(new Response("Quota exceeded", { status: 429 }));
    const adapter = new GeminiTranslatorAdapter("test-key", "gemini-2.5-flash", mockFetch);

    try {
      await adapter.translate({ lyrics, targetLang: "id", lookupCandidates: [] });
      expect.fail("Expected AiProviderError");
    } catch (error) {
      expect(error).toBeInstanceOf(AiProviderError);
      const aiErr = error as AiProviderError;
      expect(aiErr.status).toBe(429);
      expect(aiErr.retryable).toBe(true);
    }
  });

  it("maps SAFETY finishReason to non-retryable 422 AiProviderError", async () => {
    const lyrics = await NormalizedLyrics.create("Line one\nLine two");
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [{ finishReason: "SAFETY" }],
        }),
        { status: 200 },
      ),
    );
    const adapter = new GeminiTranslatorAdapter("test-key", "gemini-2.5-flash", mockFetch);

    try {
      await adapter.translate({ lyrics, targetLang: "id", lookupCandidates: [] });
      expect.fail("Expected AiProviderError");
    } catch (error) {
      expect(error).toBeInstanceOf(AiProviderError);
      const aiErr = error as AiProviderError;
      expect(aiErr.status).toBe(422);
      expect(aiErr.retryable).toBe(false);
    }
  });

  it("maps HTTP 404 to retryable AI_MODEL_NOT_FOUND and auto-discovers an active Flash model", async () => {
    const lyrics = await NormalizedLyrics.create(
      "Is this the real life?\nIs this just fantasy?",
    );

    const mockFetch = vi.fn().mockImplementation(async (input: string | URL) => {
      const url = String(input);
      if (url.endsWith("/v1beta/models")) {
        return new Response(
          JSON.stringify({
            models: [
              {
                name: "models/gemini-embedding-001",
                supportedGenerationMethods: ["embedContent"],
              },
              {
                name: "models/gemini-3.5-flash-lite",
                supportedGenerationMethods: ["generateContent"],
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("gemini-3.5-flash-lite:generateContent")) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                finishReason: "STOP",
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        detectedTitle: "Bohemian Rhapsody",
                        detectedArtist: "Queen",
                        detectionConfidence: "high",
                        lines: [
                          { lineNo: 1, translation: "Apakah ini kehidupan nyata?" },
                          { lineNo: 2, translation: "Ataukah sekadar khayalan?" },
                        ],
                        songMeaning: {
                          summary: "Refleksi batin tentang kenyataan dan penyesalan.",
                          themes: ["Eksistensi"],
                          emotionalTone: "Dramatis",
                        },
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response("Model not found", { status: 404 });
    });

    const primary = new GeminiTranslatorAdapter("test-key", "gemini-deprecated-flash", mockFetch);
    const resilient = new AutoDiscoverGeminiFallbackDecorator(
      primary,
      "test-key",
      ["gemini-deprecated-flash"],
      mockFetch,
    );

    const result = await resilient.translate({ lyrics, targetLang: "id", lookupCandidates: [] });
    expect(result.modelUsed).toBe("gemini-3.5-flash-lite");
    expect(result.detectedTitle).toBe("Bohemian Rhapsody");
  });

  it("deduplicates repeated chorus lines before calling Gemini, sends thinkingBudget: 0, and expands all line numbers", async () => {
    const lyrics = await NormalizedLyrics.create(
      [
        "Heaven by your side",
        "But when we touch, I realize",
        "Heaven by your side",
        "heaven by your side",
        "But when we touch, I realize",
      ].join("\n"),
    );

    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: "STOP",
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      detectedTitle: "Heaven by Your Side",
                      detectedArtist: "A1",
                      detectedReleaseYear: 2000,
                      detectionConfidence: "high",
                      lines: [
                        { lineNo: 1, translation: "Surga di sisimu" },
                        { lineNo: 2, translation: "Namun saat kita bersentuhan, aku sadar" },
                      ],
                      songMeaning: {
                        summary: "Kisah cinta yang menemukan kedamaian sejati.",
                        themes: ["Cinta", "Kedamaian"],
                        emotionalTone: "Romantis",
                      },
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

    const adapter = new GeminiTranslatorAdapter("test-key", "gemini-flash-latest", mockFetch);
    const result = await adapter.translate({ lyrics, targetLang: "id", lookupCandidates: [] });

    const [, init] = mockFetch.mock.calls[0]!;
    const reqBody = JSON.parse(String(init?.body)) as {
      contents: Array<{ parts: Array<{ text: string }> }>;
      generationConfig: { thinkingConfig?: { thinkingBudget?: number } };
    };

    expect(reqBody.generationConfig.thinkingConfig?.thinkingBudget).toBe(0);
    // Only 2 unique lines sent to Gemini instead of all 5
    const promptText = reqBody.contents[0]?.parts[0]?.text ?? "";
    expect(promptText).toContain("1| Heaven by your side");
    expect(promptText).toContain("2| But when we touch, I realize");
    expect(promptText).not.toContain("3|");
    expect(promptText).not.toContain("4|");
    expect(promptText).not.toContain("5|");

    // Expanded back to all 5 lines in exact order
    expect(result.lines).toEqual([
      { lineNo: 1, translation: "Surga di sisimu" },
      { lineNo: 2, translation: "Namun saat kita bersentuhan, aku sadar" },
      { lineNo: 3, translation: "Surga di sisimu" },
      { lineNo: 4, translation: "Surga di sisimu" },
      { lineNo: 5, translation: "Namun saat kita bersentuhan, aku sadar" },
    ]);
  });

  it("retries automatically once on transient HTTP 503 high-demand spike before succeeding", async () => {
    const lyrics = await NormalizedLyrics.create("Look at the stars\nLook how they shine for you");
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { code: 503, message: "High demand", status: "UNAVAILABLE" } }),
          { status: 503 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                finishReason: "STOP",
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        detectedTitle: "Yellow",
                        detectedArtist: "Coldplay",
                        detectedReleaseYear: 2000,
                        detectionConfidence: "high",
                        lines: [
                          { lineNo: 1, translation: "Lihatlah bintang-bintang" },
                          { lineNo: 2, translation: "Lihat bagaimana mereka bersinar untukmu" },
                        ],
                        songMeaning: {
                          summary: "Ungkapan kekaguman yang tulus.",
                          themes: ["Cinta"],
                          emotionalTone: "Hangat",
                        },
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

    // retryDelayMs = 0 keeps unit test instantaneous while exercising full backoff retry path
    const adapter = new GeminiTranslatorAdapter("test-key", "gemini-2.5-flash", mockFetch, 0);
    const result = await adapter.translate({ lyrics, targetLang: "id", lookupCandidates: [] });

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(result.detectedTitle).toBe("Yellow");
  });
});
