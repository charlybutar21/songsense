import type { ParsedLyricLine, TranslatedLyricLine } from "@/src/domain/entities/translation";
import { LineAlignmentError } from "@/src/domain/errors/domain-error";

export interface IndexedTranslationEntry {
  readonly lineNo: number;
  readonly translation: string;
}

/**
 * Enforces strict 1-to-1 alignment between input lyric lines and AI-produced translations,
 * preserving section headers and stanza breaks in their exact positions.
 */
export function alignTranslatedLines(
  parsedLines: readonly ParsedLyricLine[],
  aiEntries: readonly IndexedTranslationEntry[],
): readonly TranslatedLyricLine[] {
  const byLineNo = new Map<number, string>();

  for (const entry of aiEntries) {
    const trimmed = entry.translation.trim();
    if (trimmed.length > 0 && !byLineNo.has(entry.lineNo)) {
      byLineNo.set(entry.lineNo, trimmed);
    }
  }

  const missingLineNumbers: number[] = [];
  const aligned: TranslatedLyricLine[] = [];

  for (const line of parsedLines) {
    if (line.kind !== "lyric") {
      aligned.push({
        lineNo: line.lineNo,
        kind: line.kind,
        original: line.original,
        translation: null,
      });
      continue;
    }

    const translated = byLineNo.get(line.lineNo);
    if (!translated) {
      missingLineNumbers.push(line.lineNo);
      continue;
    }

    aligned.push({
      lineNo: line.lineNo,
      kind: "lyric",
      original: line.original,
      translation: translated,
    });
  }

  if (missingLineNumbers.length > 0) {
    throw new LineAlignmentError(missingLineNumbers);
  }

  return Object.freeze(aligned);
}
