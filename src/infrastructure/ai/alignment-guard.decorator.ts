import { LineAlignmentError } from "@/src/domain/errors/domain-error";
import type {
  AiTranslationRequest,
  AiTranslationResult,
  LyricTranslatorPort,
} from "@/src/domain/ports";
import { alignTranslatedLines } from "@/src/domain/services/line-alignment.service";

/**
 * Decorator that enforces 1-to-1 line alignment on translator output and performs
 * one automatic retry if the model skips or misaligns any line numbers.
 */
export class AlignmentGuardDecorator implements LyricTranslatorPort {
  constructor(
    private readonly inner: LyricTranslatorPort,
    private readonly maxAttempts = 2,
  ) {}

  public async translate(request: AiTranslationRequest): Promise<AiTranslationResult> {
    let lastError: unknown;

    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
      const result = await this.inner.translate(request);
      try {
        alignTranslatedLines(request.lyrics.lines, result.lines);
        return result;
      } catch (error) {
        if (error instanceof LineAlignmentError && attempt < this.maxAttempts) {
          lastError = error;
          continue;
        }
        throw error;
      }
    }

    throw lastError;
  }
}
