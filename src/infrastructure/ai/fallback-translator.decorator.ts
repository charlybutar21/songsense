import { AiProviderError } from "@/src/domain/errors/domain-error";
import type {
  AiTranslationRequest,
  AiTranslationResult,
  LyricTranslatorPort,
} from "@/src/domain/ports";

/**
 * Decorator that falls back to a secondary translator (e.g., gemini-2.5-flash-lite)
 * when the primary translator fails with a retryable provider error (429 / 503).
 */
export class FallbackTranslatorDecorator implements LyricTranslatorPort {
  constructor(
    private readonly primary: LyricTranslatorPort,
    private readonly fallback: LyricTranslatorPort,
  ) {}

  public async translate(request: AiTranslationRequest): Promise<AiTranslationResult> {
    try {
      return await this.primary.translate(request);
    } catch (error) {
      if (error instanceof AiProviderError && error.retryable) {
        return this.fallback.translate(request);
      }
      throw error;
    }
  }
}
