import { drizzle } from "drizzle-orm/d1";
import { DeleteHistoryItemUseCase } from "@/src/application/delete-history-item.usecase";
import { GetUserHistoryItemUseCase } from "@/src/application/get-user-history-item.usecase";
import { ListUserHistoryUseCase } from "@/src/application/list-user-history.usecase";
import { TranslateLyricsUseCase } from "@/src/application/translate-lyrics.usecase";
import { UpdateHistoryMetadataUseCase } from "@/src/application/update-history-metadata.usecase";
import type { ClockPort, IdGeneratorPort, LyricTranslatorPort } from "@/src/domain/ports";
import { AlignmentGuardDecorator } from "@/src/infrastructure/ai/alignment-guard.decorator";
import { AutoDiscoverGeminiFallbackDecorator } from "@/src/infrastructure/ai/auto-discover-gemini.decorator";
import { FallbackTranslatorDecorator } from "@/src/infrastructure/ai/fallback-translator.decorator";
import { GeminiTranslatorAdapter } from "@/src/infrastructure/ai/gemini-translator.adapter";
import { createAuth, type AppAuth } from "@/src/infrastructure/auth/better-auth.factory";
import { BetterAuthSessionAdapter } from "@/src/infrastructure/auth/session-adapter";
import { D1TranslationCatalogRepository } from "@/src/infrastructure/db/d1-catalog.repo";
import { D1UserHistoryRepository } from "@/src/infrastructure/db/d1-history.repo";
import { D1RateLimiter } from "@/src/infrastructure/db/d1-rate-limiter";
import { dbSchema } from "@/src/infrastructure/db/schema";
import { LrclibLookupAdapter } from "@/src/infrastructure/lookup/lrclib-lookup.adapter";
import type { AppRuntimeEnv } from "@/src/infrastructure/runtime-env";

const DEFAULT_PRIMARY_MODEL = "gemini-flash-latest";
const DEFAULT_FALLBACK_MODEL = "gemini-flash-lite-latest";

export interface AppContainer {
  readonly auth: AppAuth;
  readonly authSession: BetterAuthSessionAdapter;
  readonly translateLyrics: TranslateLyricsUseCase;
  readonly listUserHistory: ListUserHistoryUseCase;
  readonly getUserHistoryItem: GetUserHistoryItemUseCase;
  readonly updateHistoryMetadata: UpdateHistoryMetadataUseCase;
  readonly deleteHistoryItem: DeleteHistoryItemUseCase;
}

export interface ContainerOverrides {
  readonly translator?: LyricTranslatorPort;
  readonly clock?: ClockPort;
  readonly idGenerator?: IdGeneratorPort;
  readonly requestOrigin?: string;
}

/**
 * Stateless per-request Composition Root for Cloudflare Workers.
 * Wires concrete D1, Better Auth, LRCLIB, and Gemini adapters into pure application use cases.
 */
export function createAppContainer(
  env: AppRuntimeEnv,
  overrides?: ContainerOverrides,
): AppContainer {
  const db = drizzle(env.DB, { schema: dbSchema });
  const clock: ClockPort = overrides?.clock ?? { now: () => new Date() };
  const idGenerator: IdGeneratorPort = overrides?.idGenerator ?? {
    nextId: () => crypto.randomUUID(),
  };

  const auth = createAuth(env, overrides?.requestOrigin);
  const authSession = new BetterAuthSessionAdapter(auth);

  const catalogRepo = new D1TranslationCatalogRepository(db);
  const historyRepo = new D1UserHistoryRepository(db);
  const rateLimiter = new D1RateLimiter(db, idGenerator, clock);
  const songLookup = new LrclibLookupAdapter();

  const apiKey = env.GEMINI_API_KEY?.trim() ?? "";
  const primaryModel = env.GEMINI_PRIMARY_MODEL?.trim() || DEFAULT_PRIMARY_MODEL;
  const fallbackModel = env.GEMINI_FALLBACK_MODEL?.trim() || DEFAULT_FALLBACK_MODEL;

  const translator: LyricTranslatorPort =
    overrides?.translator ??
    new AlignmentGuardDecorator(
      new AutoDiscoverGeminiFallbackDecorator(
        new FallbackTranslatorDecorator(
          new GeminiTranslatorAdapter(apiKey, primaryModel),
          new GeminiTranslatorAdapter(apiKey, fallbackModel),
        ),
        apiKey,
        [primaryModel, fallbackModel],
      ),
      2,
    );

  return {
    auth,
    authSession,
    translateLyrics: new TranslateLyricsUseCase({
      catalogRepo,
      historyRepo,
      translator,
      songLookup,
      rateLimiter,
      idGenerator,
      clock,
    }),
    listUserHistory: new ListUserHistoryUseCase(historyRepo),
    getUserHistoryItem: new GetUserHistoryItemUseCase(historyRepo),
    updateHistoryMetadata: new UpdateHistoryMetadataUseCase(historyRepo, clock),
    deleteHistoryItem: new DeleteHistoryItemUseCase(historyRepo, clock),
  };
}
