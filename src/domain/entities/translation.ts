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
  readonly customTitle: string | null;
  readonly customArtist: string | null;
  readonly translatedLines: readonly TranslatedLyricLine[];
  readonly songMeaning: SongMeaning;
  readonly sourceLang: string;
  readonly targetLang: string;
  readonly llmModel: string;
  readonly fromCache: boolean;
}

export const UNKNOWN_TITLE = "Judul Tidak Diketahui";
export const UNKNOWN_ARTIST = "Penyanyi Tidak Diketahui";

/**
 * Formats a translated lyric item into the clean interlinear plain-text reading format.
 */
export function formatTranslationAsPlainText(detail: Pick<
  UserHistoryDetail,
  "title" | "artist" | "translatedLines" | "songMeaning"
>): string {
  const blocks: string[] = [`${detail.title} - ${detail.artist}`, ""];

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

  blocks.push("Makna Keseluruhan Cerita Lagu:");
  blocks.push(detail.songMeaning.summary);

  if (detail.songMeaning.themes.length > 0) {
    blocks.push(`Tema: ${detail.songMeaning.themes.join(", ")}`);
  }

  if (detail.songMeaning.emotionalTone) {
    blocks.push(`Nuansa: ${detail.songMeaning.emotionalTone}`);
  }

  return blocks
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
