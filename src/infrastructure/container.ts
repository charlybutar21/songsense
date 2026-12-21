import { drizzle } from "drizzle-orm/d1";
import { DeleteHistoryItemUseCase } from "@/src/application/delete-history-item.usecase";
import { GetUserHistoryItemUseCase } from "@/src/application/get-user-history-item.usecase";
import { ListUserHistoryUseCase } from "@/src/application/list-user-history.usecase";
import { CreateMeetingSessionUseCase } from "@/src/application/meeting/create-meeting-session.usecase";
import { DeleteMeetingSessionUseCase } from "@/src/application/meeting/delete-meeting-session.usecase";
import { GetMeetingSessionUseCase } from "@/src/application/meeting/get-meeting-session.usecase";
import { InterpretMeetingAudioUseCase } from "@/src/application/meeting/interpret-meeting-audio.usecase";
import { ListMeetingSessionsUseCase } from "@/src/application/meeting/list-meeting-sessions.usecase";
import { SummarizeMeetingUseCase } from "@/src/application/meeting/summarize-meeting.usecase";
import { UpdateMeetingSessionUseCase } from "@/src/application/meeting/update-meeting-session.usecase";
import { TranslateLyricsUseCase } from "@/src/application/translate-lyrics.usecase";
import { UpdateHistoryMetadataUseCase } from "@/src/application/update-history-metadata.usecase";
import type {
  ClockPort,
  IdGeneratorPort,
  LyricTranslatorPort,
  MeetingSummarizerPort,
  SpeechInterpreterPort,
} from "@/src/domain/ports";
import { AlignmentGuardDecorator } from "@/src/infrastructure/ai/alignment-guard.decorator";
import { AutoDiscoverGeminiFallbackDecorator } from "@/src/infrastructure/ai/auto-discover-gemini.decorator";
import { FallbackTranslatorDecorator } from "@/src/infrastructure/ai/fallback-translator.decorator";
import {
  FallbackMeetingSummarizerDecorator,
  GeminiMeetingSummarizerAdapter,
} from "@/src/infrastructure/ai/gemini-meeting-summarizer.adapter";
import {
  FallbackSpeechInterpreterDecorator,
  GeminiSpeechInterpreterAdapter,
} from "@/src/infrastructure/ai/gemini-speech-interpreter.adapter";
import { GeminiTranslatorAdapter } from "@/src/infrastructure/ai/gemini-translator.adapter";
import { createAuth, type AppAuth } from "@/src/infrastructure/auth/better-auth.factory";
import { BetterAuthSessionAdapter } from "@/src/infrastructure/auth/session-adapter";
import { D1TranslationCatalogRepository } from "@/src/infrastructure/db/d1-catalog.repo";
import { D1UserHistoryRepository } from "@/src/infrastructure/db/d1-history.repo";
import { D1MeetingSessionRepository } from "@/src/infrastructure/db/d1-meeting.repo";
import { D1RateLimiter } from "@/src/infrastructure/db/d1-rate-limiter";
import { dbSchema } from "@/src/infrastructure/db/schema";
import { LrclibLookupAdapter } from "@/src/infrastructure/lookup/lrclib-lookup.adapter";
import type { AppRuntimeEnv } from "@/src/infrastructure/runtime-env";

const DEFAULT_PRIMARY_MODEL = "gemini-flash-latest";
const DEFAULT_FALLBACK_MODEL = "gemini-flash-lite-latest";
const DEFAULT_SPEECH_PRIMARY_MODEL = "gemini-2.5-flash";
const DEFAULT_SPEECH_FALLBACK_MODEL = "gemini-2.5-flash-lite";

export interface AppContainer {
  readonly auth: AppAuth;
  readonly authSession: BetterAuthSessionAdapter;
  readonly translateLyrics: TranslateLyricsUseCase;
  readonly listUserHistory: ListUserHistoryUseCase;
  readonly getUserHistoryItem: GetUserHistoryItemUseCase;
  readonly updateHistoryMetadata: UpdateHistoryMetadataUseCase;
  readonly deleteHistoryItem: DeleteHistoryItemUseCase;
  readonly createMeetingSession: CreateMeetingSessionUseCase;
  readonly listMeetingSessions: ListMeetingSessionsUseCase;
  readonly getMeetingSession: GetMeetingSessionUseCase;
  readonly updateMeetingSession: UpdateMeetingSessionUseCase;
  readonly deleteMeetingSession: DeleteMeetingSessionUseCase;
  readonly interpretMeetingAudio: InterpretMeetingAudioUseCase;
  readonly summarizeMeeting: SummarizeMeetingUseCase;
}

export interface ContainerOverrides {
  readonly translator?: LyricTranslatorPort;
  readonly speechInterpreter?: SpeechInterpreterPort;
  readonly meetingSummarizer?: MeetingSummarizerPort;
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
  const meetingRepo = new D1MeetingSessionRepository(db);
  const rateLimiter = new D1RateLimiter(db, idGenerator, clock);
  const songLookup = new LrclibLookupAdapter();

  const apiKey = env.GEMINI_API_KEY?.trim() ?? "";
  const primaryModel = env.GEMINI_PRIMARY_MODEL?.trim() || DEFAULT_PRIMARY_MODEL;
  const fallbackModel = env.GEMINI_FALLBACK_MODEL?.trim() || DEFAULT_FALLBACK_MODEL;
  const speechPrimaryModel =
    env.GEMINI_SPEECH_PRIMARY_MODEL?.trim() || DEFAULT_SPEECH_PRIMARY_MODEL;
  const speechFallbackModel =
    env.GEMINI_SPEECH_FALLBACK_MODEL?.trim() || DEFAULT_SPEECH_FALLBACK_MODEL;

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

  const speechInterpreter: SpeechInterpreterPort =
    overrides?.speechInterpreter ??
    new FallbackSpeechInterpreterDecorator(
      new GeminiSpeechInterpreterAdapter(apiKey, speechPrimaryModel),
      new GeminiSpeechInterpreterAdapter(apiKey, speechFallbackModel),
      apiKey,
      [speechPrimaryModel, speechFallbackModel],
    );

  const meetingSummarizer: MeetingSummarizerPort =
    overrides?.meetingSummarizer ??
    new FallbackMeetingSummarizerDecorator(
      new GeminiMeetingSummarizerAdapter(apiKey, primaryModel),
      new GeminiMeetingSummarizerAdapter(apiKey, fallbackModel),
      apiKey,
      [primaryModel, fallbackModel],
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
    createMeetingSession: new CreateMeetingSessionUseCase(meetingRepo, idGenerator, clock),
    listMeetingSessions: new ListMeetingSessionsUseCase(meetingRepo),
    getMeetingSession: new GetMeetingSessionUseCase(meetingRepo),
    updateMeetingSession: new UpdateMeetingSessionUseCase(meetingRepo, clock),
    deleteMeetingSession: new DeleteMeetingSessionUseCase(meetingRepo, clock),
    interpretMeetingAudio: new InterpretMeetingAudioUseCase({
      meetingRepo,
      interpreter: speechInterpreter,
      rateLimiter,
      idGenerator,
      clock,
    }),
    summarizeMeeting: new SummarizeMeetingUseCase({
      meetingRepo,
      summarizer: meetingSummarizer,
      rateLimiter,
      clock,
    }),
  };
}
