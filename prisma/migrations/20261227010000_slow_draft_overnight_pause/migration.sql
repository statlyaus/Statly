-- Additive nullable columns for slow-draft overnight quiet-hours pause (0-23 in LeagueSettings.timeZone).
-- Metadata-only in PostgreSQL 16; safe to apply ahead of the release.
ALTER TABLE "LeagueSettings" ADD COLUMN "overnightPauseStartHour" INTEGER;
ALTER TABLE "LeagueSettings" ADD COLUMN "overnightPauseEndHour" INTEGER;
