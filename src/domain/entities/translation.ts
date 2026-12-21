export type DetectionConfidence = "high" | "medium" | "low";
export type EffectiveConfidence = DetectionConfidence | "manual";
export type LineKind = "lyric" | "section" | "empty";

export interface ParsedLyricLine {
  readonly lineNo: number;
  readonly kind: LineKind;
  readonly original: string;
}

export interface TranslatedLyricLine extends ParsedLyricLine {
  readonly translation: string | null;
}

export interface SongMeaning {
  readonly summary: string;
  readonly themes: readonly string[];
  readonly emotionalTone: string;
}

export interface SongLookupCandidate {
  readonly title: string;
  readonly artist: string;
  readonly source: "lrclib";
}

export interface CanonicalTranslation {
  readonly id: string;
  readonly lyricsHash: string;
  readonly sourceLang: string;
  readonly targetLang: string;
  readonly isCanonical: boolean;
  readonly detectedTitle: string;
  readonly detectedArtist: string;
  readonly detectedReleaseYear: number | null;
  readonly detectionConfidence: DetectionConfidence;
  readonly rawLyrics: string;
  readonly translatedLines: readonly TranslatedLyricLine[];
  readonly songMeaning: SongMeaning;
  readonly llmModel: string;
  readonly createdAt: Date;
}

export interface UserHistorySummary {
  readonly id: string;
  readonly translationId: string;
  readonly title: string;
  readonly artist: string;
  readonly releaseYear: number | null;
  readonly confidence: EffectiveConfidence;
  readonly isCustomized: boolean;
  readonly emotionalTone: string;
  readonly lineCount: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface UserHistoryDetail extends UserHistorySummary {
  readonly detectedTitle: string;
  readonly detectedArtist: string;
  readonly detectedReleaseYear: number | null;
  readonly customTitle: string | null;
  readonly customArtist: string | null;
  readonly customReleaseYear: number | null;
  readonly translatedLines: readonly TranslatedLyricLine[];
  readonly songMeaning: SongMeaning;
  readonly sourceLang: string;
  readonly targetLang: string;
  readonly llmModel: string;
  readonly fromCache: boolean;
}

export const UNKNOWN_TITLE = "Unknown Title";
export const UNKNOWN_ARTIST = "Unknown Artist";
export const LEGACY_UNKNOWN_ARTIST = "Penyanyi Tidak Diketahui";

export function sanitizeReleaseYear(year: number | null | undefined): number | null {
  if (typeof year !== "number" || !Number.isInteger(year)) return null;
  const maxYear = new Date().getUTCFullYear() + 1;
  if (year < 1900 || year > maxYear) return null;
  return year;
}

/**
 * Formats a translated lyric item into the clean interlinear plain-text reading format.
 */
export function formatTranslationAsPlainText(detail: Pick<
  UserHistoryDetail,
  "title" | "artist" | "releaseYear" | "translatedLines" | "songMeaning"
>): string {
  const yearSuffix = detail.releaseYear ? ` (${detail.releaseYear})` : "";
  const blocks: string[] = [`${detail.title} - ${detail.artist}${yearSuffix}`, ""];

  for (const line of detail.translatedLines) {
    if (line.kind === "empty") {
      blocks.push("");
      continue;
    }

    if (line.kind === "section") {
      blocks.push(line.original, "");
      continue;
    }

    blocks.push(line.original);
    if (line.translation) {
      blocks.push(line.translation);
    }
    blocks.push("");
  }

  blocks.push("Overall Song Meaning:");
  blocks.push(detail.songMeaning.summary);

  if (detail.songMeaning.themes.length > 0) {
    blocks.push(`Themes: ${detail.songMeaning.themes.join(", ")}`);
  }

  if (detail.songMeaning.emotionalTone) {
    blocks.push(`Mood: ${detail.songMeaning.emotionalTone}`);
  }

  return blocks
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
