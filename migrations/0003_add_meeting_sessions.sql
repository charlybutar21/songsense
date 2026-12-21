-- Migration 0003: Live Meeting Translation Sessions & Segments
-- Target: Cloudflare D1 (SQLite)

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS meeting_sessions (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    source_lang TEXT NOT NULL DEFAULT 'zh',
    target_lang TEXT NOT NULL DEFAULT 'id',
    direction_mode TEXT NOT NULL DEFAULT 'two_way' CHECK (direction_mode IN ('one_way', 'two_way')),
    summary_json TEXT,
    segment_count INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_meeting_sessions_user_active_updated
    ON meeting_sessions(user_id, updated_at DESC)
    WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS meeting_segments (
    id TEXT PRIMARY KEY NOT NULL,
    session_id TEXT NOT NULL REFERENCES meeting_sessions(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    sequence_no INTEGER NOT NULL,
    idempotency_key TEXT,
    detected_lang TEXT NOT NULL,
    original_text TEXT NOT NULL,
    romanization TEXT,
    translated_text TEXT NOT NULL,
    audio_source TEXT NOT NULL DEFAULT 'mic' CHECK (audio_source IN ('mic', 'tab', 'mixed')),
    duration_ms INTEGER NOT NULL DEFAULT 0,
    llm_model TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_meeting_segments_session_seq
    ON meeting_segments(session_id, sequence_no ASC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_meeting_segments_user_idempotency
    ON meeting_segments(user_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;
