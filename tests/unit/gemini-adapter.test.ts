import { describe, expect, it, vi } from "vitest";
import { AiProviderError } from "@/src/domain/errors/domain-error";
import { NormalizedLyrics } from "@/src/domain/value-objects/normalized-lyrics";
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
});
