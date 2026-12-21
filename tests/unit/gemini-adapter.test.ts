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
});
