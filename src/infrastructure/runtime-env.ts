import { env as cloudflareEnv } from "cloudflare:workers";

export interface AppRuntimeEnv {
  readonly DB: D1Database;
  readonly GEMINI_API_KEY?: string;
  readonly BETTER_AUTH_SECRET?: string;
  readonly BETTER_AUTH_URL?: string;
  readonly GEMINI_PRIMARY_MODEL?: string;
  readonly GEMINI_FALLBACK_MODEL?: string;
  readonly GEMINI_SPEECH_PRIMARY_MODEL?: string;
  readonly GEMINI_SPEECH_FALLBACK_MODEL?: string;
}

export function getRuntimeEnv(): AppRuntimeEnv {
  const raw = cloudflareEnv as unknown as Partial<AppRuntimeEnv>;
  if (!raw?.DB) {
    throw new Error("Binding Cloudflare D1 `DB` tidak tersedia di runtime env.");
  }

  return {
    DB: raw.DB,
    GEMINI_API_KEY: raw.GEMINI_API_KEY ?? process.env.GEMINI_API_KEY,
    BETTER_AUTH_SECRET: raw.BETTER_AUTH_SECRET ?? process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: raw.BETTER_AUTH_URL ?? process.env.BETTER_AUTH_URL,
    GEMINI_PRIMARY_MODEL: raw.GEMINI_PRIMARY_MODEL ?? process.env.GEMINI_PRIMARY_MODEL,
    GEMINI_FALLBACK_MODEL: raw.GEMINI_FALLBACK_MODEL ?? process.env.GEMINI_FALLBACK_MODEL,
    GEMINI_SPEECH_PRIMARY_MODEL:
      raw.GEMINI_SPEECH_PRIMARY_MODEL ?? process.env.GEMINI_SPEECH_PRIMARY_MODEL,
    GEMINI_SPEECH_FALLBACK_MODEL:
      raw.GEMINI_SPEECH_FALLBACK_MODEL ?? process.env.GEMINI_SPEECH_FALLBACK_MODEL,
  };
}
