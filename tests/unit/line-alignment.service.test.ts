import { describe, expect, it } from "vitest";
import { formatTranslationAsPlainText } from "@/src/domain/entities/translation";
import { LineAlignmentError } from "@/src/domain/errors/domain-error";
import { alignTranslatedLines } from "@/src/domain/services/line-alignment.service";
import { NormalizedLyrics } from "@/src/domain/value-objects/normalized-lyrics";

describe("alignTranslatedLines & plain-text formatter", () => {
  it("aligns every lyric line 1-to-1 while preserving sections and stanza breaks", async () => {
    const normalized = await NormalizedLyrics.create(
      "[Verse 1]\nLook at the stars\nLook how they shine for you\n\nAnd everything you do",
    );

    const aligned = alignTranslatedLines(normalized.lines, [
      { lineNo: 2, translation: "Lihatlah bintang-bintang itu" },
      { lineNo: 3, translation: "Lihat bagaimana mereka bersinar untukmu" },
      { lineNo: 5, translation: "Dan semua hal yang kau lakukan" },
    ]);

    expect(aligned).toEqual([
      { lineNo: 1, kind: "section", original: "[Verse 1]", translation: null },
      {
        lineNo: 2,
        kind: "lyric",
        original: "Look at the stars",
        translation: "Lihatlah bintang-bintang itu",
      },
      {
        lineNo: 3,
        kind: "lyric",
        original: "Look how they shine for you",
        translation: "Lihat bagaimana mereka bersinar untukmu",
      },
      { lineNo: 4, kind: "empty", original: "", translation: null },
      {
        lineNo: 5,
        kind: "lyric",
        original: "And everything you do",
        translation: "Dan semua hal yang kau lakukan",
      },
    ]);

    const plainText = formatTranslationAsPlainText({
      title: "Yellow",
      artist: "Coldplay",
      releaseYear: 2000,
      translatedLines: aligned,
      songMeaning: {
        summary: "Lagu tentang kekaguman dan pengabdian tulus kepada seseorang yang dicintai.",
        themes: ["Cinta Tulus", "Pengabdian"],
        emotionalTone: "Hangat dan melankolis",
      },
    });

    expect(plainText).toContain("Yellow - Coldplay (2000)");
    expect(plainText).toContain("Look at the stars\nLihatlah bintang-bintang itu");
    expect(plainText).toContain("Makna Keseluruhan Cerita Lagu:\nLagu tentang kekaguman");
  });

  it("throws LineAlignmentError listing missing line numbers when AI skips a line", async () => {
    const normalized = await NormalizedLyrics.create(
      "Line one here\nLine two here\nLine three here",
    );

    try {
      alignTranslatedLines(normalized.lines, [
        { lineNo: 1, translation: "Baris satu" },
        { lineNo: 3, translation: "Baris tiga" },
      ]);
      expect.fail("Expected LineAlignmentError");
    } catch (error) {
      expect(error).toBeInstanceOf(LineAlignmentError);
      expect((error as LineAlignmentError).missingLineNumbers).toEqual([2]);
    }
  });
});
