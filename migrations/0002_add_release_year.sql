-- Migration 0002: Add nullable release year columns for canonical catalog and per-user overrides
ALTER TABLE translation_catalog ADD COLUMN detected_release_year INTEGER;
ALTER TABLE user_histories ADD COLUMN custom_release_year INTEGER;
