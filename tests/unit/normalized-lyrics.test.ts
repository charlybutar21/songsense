import { describe, expect, it } from "vitest";
import { ValidationError } from "@/src/domain/errors/domain-error";
import { LYRICS_LIMITS, NormalizedLyrics } from "@/src/domain/value-objects/normalized-lyrics";

describe("NormalizedLyrics value object", () => {
  it("normalizes CRLF, collapses extra blank lines, and classifies sections vs lyrics", async () => {
    const raw = [
      "  [Verse 1]  ",
      "  Hello darkness, my old friend",
      "  I've come to talk with you again",
      "",
      "",
      "",
      "  [Chorus]",
      "  (Yeah, in the sound of silence)",
      "",
    ].join("\r\n");

    const normalized = await NormalizedLyrics.create(raw);

    expect(normalized.lyricLineCount).toBe(3);
    expect(normalized.lines).toEqual([
      { lineNo: 1, kind: "section", original: "[Verse 1]" },
      { lineNo: 2, kind: "lyric", original: "Hello darkness, my old friend" },
      { lineNo: 3, kind: "lyric", original: "I've come to talk with you again" },
      { lineNo: 4, kind: "empty", original: "" },
      { lineNo: 5, kind: "section", original: "[Chorus]" },
      { lineNo: 6, kind: "lyric", original: "(Yeah, in the sound of silence)" },
    ]);
  });

  it("produces an identical deterministic SHA-256 hash regardless of casing or extra spacing", async () => {
    const first = await NormalizedLyrics.create(
      "[Verse 1]\nLook at the stars\nLook how they shine for you",
    );
    const second = await NormalizedLyrics.create(
      "  look at the   stars \r\n\r\nLOOK HOW THEY SHINE FOR YOU  ",
    );

    expect(first.lyricsHash).toHaveLength(64);
    expect(first.lyricsHash).toBe(second.lyricsHash);
  });

  it("rejects empty input, too few lines, and oversized input with ValidationError", async () => {
    await expect(NormalizedLyrics.create("   \n\n  ")).rejects.toThrow(ValidationError);
    await expect(NormalizedLyrics.create("Only one line here")).rejects.toThrow(ValidationError);
    await expect(
      NormalizedLyrics.create("a".repeat(LYRICS_LIMITS.MAX_RAW_CHARS + 1)),
    ).rejects.toThrow(ValidationError);

    const tooManyLines = Array.from(
      { length: LYRICS_LIMITS.MAX_LYRIC_LINES + 1 },
      (_, idx) => `Lyric line number ${idx + 1}`,
    ).join("\n");
    await expect(NormalizedLyrics.create(tooManyLines)).rejects.toThrow(ValidationError);
  });

  it("extracts distinct multi-word search snippets for song lookup", async () => {
    const normalized = await NormalizedLyrics.create(
      "Whoa\nIs this the real life?\nIs this just fantasy?\nCaught in a landslide\nIs this the real life?",
    );

    expect(normalized.extractSearchSnippets(3)).toEqual([
      "Is this the real life?",
      "Is this just fantasy?",
      "Caught in a landslide",
    ]);
  });
});
