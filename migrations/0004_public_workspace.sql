-- Migration 0004: Public Shared Workspace + Public Indexes
-- Preserves all existing user translations & live translate sessions under a shared public owner.

INSERT OR IGNORE INTO user (id, name, email, email_verified, image, created_at, updated_at)
VALUES (
    'public-community',
    'VoiceSense Community',
    'public@voicesense.local',
    1,
    NULL,
    1734739200000,
    1734739200000
);

-- Move active lyric histories into the shared public library without creating duplicates.
UPDATE user_histories
SET user_id = 'public-community'
WHERE user_id <> 'public-community'
  AND deleted_at IS NULL
  AND translation_id NOT IN (
      SELECT translation_id
      FROM user_histories
      WHERE user_id = 'public-community'
        AND deleted_at IS NULL
  );

-- Move existing Live Translate sessions & segments into the shared public archive.
UPDATE meeting_sessions
SET user_id = 'public-community'
WHERE user_id <> 'public-community';

UPDATE meeting_segments
SET user_id = 'public-community'
WHERE user_id <> 'public-community';

CREATE INDEX IF NOT EXISTS idx_histories_public_active_updated
    ON user_histories(updated_at DESC)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_meeting_sessions_public_active_updated
    ON meeting_sessions(updated_at DESC)
    WHERE deleted_at IS NULL;
