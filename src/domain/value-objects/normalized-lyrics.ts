import type { ParsedLyricLine } from "@/src/domain/entities/translation";
import { ValidationError } from "@/src/domain/errors/domain-error";

export const LYRICS_LIMITS = {
  MIN_LYRIC_LINES: 2,
  MAX_LYRIC_LINES: 250,
  MAX_RAW_CHARS: 12_000,
} as const;

const SECTION_HEADER_PATTERN =
  /^\[(intro|verse|pre-chorus|pre chorus|chorus|post-chorus|post chorus|bridge|outro|hook|refrain|interlude|instrumental|solo|breakdown|coda|rap|spoken|part|ad-lib|ad lib|tag)(\s+[^\]]{1,40})?\]$/i;

const CONTROL_CHARS_PATTERN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export class NormalizedLyrics {
  public readonly normalizedText: string;
  public readonly lines: readonly ParsedLyricLine[];
  public readonly lyricLineCount: number;
  public readonly lyricsHash: string;

  private constructor(
    normalizedText: string,
    lines: readonly ParsedLyricLine[],
    lyricLineCount: number,
    lyricsHash: string,
  ) {
    this.normalizedText = normalizedText;
    this.lines = lines;
    this.lyricLineCount = lyricLineCount;
    this.lyricsHash = lyricsHash;
  }

  public static async create(rawInput: string): Promise<NormalizedLyrics> {
    if (typeof rawInput !== "string") {
      throw new ValidationError("Lirik lagu harus berupa teks.");
    }

    const sanitized = rawInput
      .replace(CONTROL_CHARS_PATTERN, "")
      .replace(/\r\n?/g, "\n")
      .trim();

    if (sanitized.length === 0) {
      throw new ValidationError("Silakan tempel lirik lagu terlebih dahulu.", {
        rawLyrics: "Lirik tidak boleh kosong.",
      });
    }

    if (sanitized.length > LYRICS_LIMITS.MAX_RAW_CHARS) {
      throw new ValidationError(
        `Lirik terlalu panjang (maksimal ${LYRICS_LIMITS.MAX_RAW_CHARS.toLocaleString("id-ID")} karakter).`,
        {
          rawLyrics: `Maksimal ${LYRICS_LIMITS.MAX_RAW_CHARS} karakter.`,
        },
      );
    }

    const rawSplit = sanitized.split("\n");
    const parsedLines: ParsedLyricLine[] = [];
    let consecutiveEmpty = 0;
    let lyricCount = 0;

    for (const rawLine of rawSplit) {
      const cleaned = rawLine.replace(/\s+/g, " ").trim();

      if (cleaned.length === 0) {
        consecutiveEmpty += 1;
        // Collapse 2+ blank lines into a single stanza break so formatting stays crisp.
        if (consecutiveEmpty === 1 && parsedLines.length > 0) {
          parsedLines.push({
            lineNo: parsedLines.length + 1,
            kind: "empty",
            original: "",
          });
        }
        continue;
      }

      consecutiveEmpty = 0;
      const isSection = SECTION_HEADER_PATTERN.test(cleaned);
      if (!isSection) {
        lyricCount += 1;
      }

      parsedLines.push({
        lineNo: parsedLines.length + 1,
        kind: isSection ? "section" : "lyric",
        original: cleaned,
      });
    }

    // Remove trailing empty line if present.
    while (parsedLines.length > 0 && parsedLines[parsedLines.length - 1]?.kind === "empty") {
      parsedLines.pop();
    }

    if (lyricCount < LYRICS_LIMITS.MIN_LYRIC_LINES) {
      throw new ValidationError(
        `Masukkan minimal ${LYRICS_LIMITS.MIN_LYRIC_LINES} baris lirik lagu agar konteks dan terjemahan akurat.`,
        {
          rawLyrics: `Minimal ${LYRICS_LIMITS.MIN_LYRIC_LINES} baris lirik.`,
        },
      );
    }

    if (lyricCount > LYRICS_LIMITS.MAX_LYRIC_LINES) {
      throw new ValidationError(
        `Jumlah baris lirik melebihi batas (${LYRICS_LIMITS.MAX_LYRIC_LINES} baris).`,
        {
          rawLyrics: `Maksimal ${LYRICS_LIMITS.MAX_LYRIC_LINES} baris lirik.`,
        },
      );
    }

    const normalizedText = parsedLines.map((line) => line.original).join("\n");
    const canonicalHashInput = parsedLines
      .filter((line) => line.kind === "lyric")
      .map((line) => line.original.toLowerCase())
      .join("\n");

    const lyricsHash = await sha256Hex(canonicalHashInput);

    return new NormalizedLyrics(
      normalizedText,
      Object.freeze(parsedLines),
      lyricCount,
      lyricsHash,
    );
  }

  public getTranslatableLines(): readonly { readonly lineNo: number; readonly original: string }[] {
    return this.lines
      .filter((line) => line.kind === "lyric")
      .map((line) => ({ lineNo: line.lineNo, original: line.original }));
  }

  /**
   * Selects up to 3 distinctive lines for best-effort external song metadata lookup.
   */
  public extractSearchSnippets(maxSnippets = 3): readonly string[] {
    const seen = new Set<string>();
    const candidates: string[] = [];

    for (const line of this.lines) {
      if (line.kind !== "lyric") continue;
      const wordCount = line.original.split(" ").filter(Boolean).length;
      if (wordCount < 4) continue;
      const key = line.original.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push(line.original);
      if (candidates.length >= maxSnippets) break;
    }

    if (candidates.length === 0) {
      return this.lines
        .filter((line) => line.kind === "lyric")
        .slice(0, maxSnippets)
        .map((line) => line.original);
    }

    return candidates;
  }
}

async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}
