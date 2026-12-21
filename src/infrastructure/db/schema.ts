import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
  refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
  scope: text("scope"),
  password: text("password"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }),
});

export const translationCatalog = sqliteTable("translation_catalog", {
  id: text("id").primaryKey(),
  lyricsHash: text("lyrics_hash").notNull(),
  sourceLang: text("source_lang").notNull().default("en"),
  targetLang: text("target_lang").notNull().default("id"),
  isCanonical: integer("is_canonical", { mode: "boolean" }).notNull().default(true),
  detectedTitle: text("detected_title").notNull().default("Judul Tidak Diketahui"),
  detectedArtist: text("detected_artist").notNull().default("Penyanyi Tidak Diketahui"),
  detectedReleaseYear: integer("detected_release_year"),
  detectionConfidence: text("detection_confidence").notNull(),
  rawLyrics: text("raw_lyrics").notNull(),
  translatedLinesJson: text("translated_lines_json").notNull(),
  songMeaningJson: text("song_meaning_json").notNull(),
  llmModel: text("llm_model").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const userHistories = sqliteTable("user_histories", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  translationId: text("translation_id")
    .notNull()
    .references(() => translationCatalog.id, { onDelete: "restrict" }),
  idempotencyKey: text("idempotency_key"),
  customTitle: text("custom_title"),
  customArtist: text("custom_artist"),
  customReleaseYear: integer("custom_release_year"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
});

export const rateLimitEvents = sqliteTable("rate_limit_events", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  action: text("action").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const meetingSessions = sqliteTable("meeting_sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  sourceLang: text("source_lang").notNull().default("zh"),
  targetLang: text("target_lang").notNull().default("id"),
  directionMode: text("direction_mode").notNull().default("two_way"),
  summaryJson: text("summary_json"),
  segmentCount: integer("segment_count").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
});

export const meetingSegments = sqliteTable("meeting_segments", {
  id: text("id").primaryKey(),
  sessionId: text("session_id")
    .notNull()
    .references(() => meetingSessions.id, { onDelete: "cascade" }),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  sequenceNo: integer("sequence_no").notNull(),
  idempotencyKey: text("idempotency_key"),
  detectedLang: text("detected_lang").notNull(),
  originalText: text("original_text").notNull(),
  romanization: text("romanization"),
  translatedText: text("translated_text").notNull(),
  audioSource: text("audio_source").notNull().default("mic"),
  durationMs: integer("duration_ms").notNull().default(0),
  llmModel: text("llm_model").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const dbSchema = {
  user,
  session,
  account,
  verification,
  translationCatalog,
  userHistories,
  rateLimitEvents,
  meetingSessions,
  meetingSegments,
};
