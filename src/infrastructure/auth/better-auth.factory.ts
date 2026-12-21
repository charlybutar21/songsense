import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/d1";
import { WebCryptoPbkdf2Hasher } from "@/src/infrastructure/auth/pbkdf2-hasher";
import { dbSchema } from "@/src/infrastructure/db/schema";

export interface AuthFactoryEnv {
  readonly DB: D1Database;
  readonly BETTER_AUTH_SECRET?: string;
  readonly BETTER_AUTH_URL?: string;
}

const DEV_FALLBACK_SECRET = "songsense-local-dev-only-secret-change-in-production-32chars";

export function createAuth(env: AuthFactoryEnv, requestOrigin?: string) {
  const db = drizzle(env.DB, { schema: dbSchema });
  const baseURL = env.BETTER_AUTH_URL ?? requestOrigin ?? "http://localhost:5173";
  const isHttps = baseURL.startsWith("https://");
  const secret = env.BETTER_AUTH_SECRET?.trim() || DEV_FALLBACK_SECRET;

  if (isHttps && secret === DEV_FALLBACK_SECRET) {
    throw new Error("BETTER_AUTH_SECRET wajib diset di environment production.");
  }

  const hasher = new WebCryptoPbkdf2Hasher(100_000);

  return betterAuth({
    appName: "VoiceSense",
    baseURL,
    secret,
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: {
        user: dbSchema.user,
        session: dbSchema.session,
        account: dbSchema.account,
        verification: dbSchema.verification,
      },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      autoSignIn: true,
      password: {
        hash: (password) => hasher.hash(password),
        verify: (data) => hasher.verify(data),
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 14,
      updateAge: 60 * 60 * 24,
      cookieCache: {
        enabled: true,
        maxAge: 60 * 5,
      },
    },
    trustedOrigins: [baseURL, ...(requestOrigin ? [requestOrigin] : [])],
    advanced: {
      useSecureCookies: isHttps,
      defaultCookieAttributes: {
        httpOnly: true,
        secure: isHttps,
        sameSite: "lax",
        path: "/",
      },
      ipAddress: {
        ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for"],
      },
    },
  });
}

export type AppAuth = ReturnType<typeof createAuth>;
