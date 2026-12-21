import { describe, expect, it, vi } from "vitest";
import { AiProviderError, LineAlignmentError } from "@/src/domain/errors/domain-error";
import type { AiTranslationResult, LyricTranslatorPort } from "@/src/domain/ports";
import { NormalizedLyrics } from "@/src/domain/value-objects/normalized-lyrics";
import { AlignmentGuardDecorator } from "@/src/infrastructure/ai/alignment-guard.decorator";
import { FallbackTranslatorDecorator } from "@/src/infrastructure/ai/fallback-translator.decorator";

const SAMPLE_RESULT: AiTranslationResult = {
  detectedTitle: "Fix You",
  detectedArtist: "Coldplay",
  detectedReleaseYear: 2005,
  detectionConfidence: "high",
  lines: [
    { lineNo: 1, translation: "Saat kau berusaha sebaik mungkin namun gagal" },
    { lineNo: 2, translation: "Saat kau mendapat apa yang kau mau tapi bukan yang kau butuh" },
  ],
  songMeaning: {
    summary: "Lagu tentang menghibur seseorang di masa tersulit.",
    themes: ["Harapan", "Dukungan"],
    emotionalTone: "Menyentuh",
  },
  modelUsed: "gemini-2.5-flash",
};

describe("AI Translator Decorators", () => {
  it("FallbackTranslatorDecorator delegates to fallback model on retryable provider error", async () => {
    const lyrics = await NormalizedLyrics.create(
      "When you try your best, but you don't succeed\nWhen you get what you want, but not what you need",
    );

    const primary: LyricTranslatorPort = {
      translate: vi.fn().mockRejectedValue(
        new AiProviderError("Quota exceeded", { status: 429, retryable: true }),
      ),
    };
    const fallback: LyricTranslatorPort = {
      translate: vi.fn().mockResolvedValue({ ...SAMPLE_RESULT, modelUsed: "gemini-2.5-flash-lite" }),
    };

    const decorator = new FallbackTranslatorDecorator(primary, fallback);
    const result = await decorator.translate({ lyrics, targetLang: "id", lookupCandidates: [] });

    expect(result.modelUsed).toBe("gemini-2.5-flash-lite");
    expect(primary.translate).toHaveBeenCalledTimes(1);
    expect(fallback.translate).toHaveBeenCalledTimes(1);
  });

  it("FallbackTranslatorDecorator does not swallow non-retryable errors", async () => {
    const lyrics = await NormalizedLyrics.create("Line one\nLine two");
    const primary: LyricTranslatorPort = {
      translate: vi.fn().mockRejectedValue(
        new AiProviderError("Invalid API key", { status: 401, retryable: false }),
      ),
    };
    const fallback: LyricTranslatorPort = {
      translate: vi.fn(),
    };

    const decorator = new FallbackTranslatorDecorator(primary, fallback);
    await expect(
      decorator.translate({ lyrics, targetLang: "id", lookupCandidates: [] }),
    ).rejects.toThrow("Invalid API key");
    expect(fallback.translate).not.toHaveBeenCalled();
  });

  it("AlignmentGuardDecorator retries once when first AI output skips a line", async () => {
    const lyrics = await NormalizedLyrics.create(
      "When you try your best, but you don't succeed\nWhen you get what you want, but not what you need",
    );

    const inner: LyricTranslatorPort = {
      translate: vi
        .fn()
        .mockResolvedValueOnce({ ...SAMPLE_RESULT, lines: [SAMPLE_RESULT.lines[0]!] })
        .mockResolvedValueOnce(SAMPLE_RESULT),
    };

    const guard = new AlignmentGuardDecorator(inner, 2);
    const result = await guard.translate({ lyrics, targetLang: "id", lookupCandidates: [] });

    expect(inner.translate).toHaveBeenCalledTimes(2);
    expect(result.lines).toHaveLength(2);
  });

  it("AlignmentGuardDecorator throws LineAlignmentError when retries are exhausted", async () => {
    const lyrics = await NormalizedLyrics.create("First line\nSecond line");
    const inner: LyricTranslatorPort = {
      translate: vi.fn().mockResolvedValue({
        ...SAMPLE_RESULT,
        lines: [{ lineNo: 1, translation: "Baris pertama" }],
      }),
    };

    const guard = new AlignmentGuardDecorator(inner, 2);
    await expect(
      guard.translate({ lyrics, targetLang: "id", lookupCandidates: [] }),
    ).rejects.toThrow(LineAlignmentError);
    expect(inner.translate).toHaveBeenCalledTimes(2);
  });
});
