-- The final ladder, finals and premier of a season, frozen when its league starts the next one
-- (src/server/leagues/seasonResult.ts). Only adds a nullable column. No backfill: a season that ended
-- before this has no recorded result, and the page says so.
ALTER TABLE "LeagueSeason" ADD COLUMN "finalResultJson" JSONB;
