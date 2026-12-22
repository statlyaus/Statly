-- Season rollover (contract step after 20261222100000_draft_season_id). A league that starts a new
-- season keeps last season's draft and rounds, so a league has one draft per season instead of one
-- draft, and both tables must name their season. Every writer has set "seasonId" since that
-- migration; rows written by the release before it, while it was being deployed, are backfilled here.
-- Nothing is deleted: the migration stops if a row cannot be given a season.

UPDATE "Draft" AS d SET "seasonId" = l."activeSeasonId"
FROM "League" AS l WHERE l."id" = d."leagueId" AND d."seasonId" IS NULL;

UPDATE "LeagueCompetitionRound" AS r SET "seasonId" = l."activeSeasonId"
FROM "League" AS l WHERE l."id" = r."leagueId" AND r."seasonId" IS NULL;

DO $$
DECLARE
  missing_drafts INTEGER;
  missing_rounds INTEGER;
  shared_seasons INTEGER;
BEGIN
  SELECT COUNT(*) INTO missing_drafts FROM "Draft" WHERE "seasonId" IS NULL;
  SELECT COUNT(*) INTO missing_rounds FROM "LeagueCompetitionRound" WHERE "seasonId" IS NULL;
  SELECT COUNT(*) INTO shared_seasons
    FROM (SELECT "seasonId" FROM "Draft" GROUP BY "seasonId" HAVING COUNT(*) > 1) AS shared;
  IF missing_drafts > 0 OR missing_rounds > 0 OR shared_seasons > 0 THEN
    RAISE EXCEPTION 'Season rollover: % Draft and % LeagueCompetitionRound rows have no season (their league has no active season), and % seasons have more than one draft. Give each row its season, then run this migration again.',
      missing_drafts, missing_rounds, shared_seasons;
  END IF;
END $$;

-- One draft per season instead of one per league.
ALTER TABLE "Draft" ALTER COLUMN "seasonId" SET NOT NULL;
DROP INDEX "Draft_leagueId_key";
DROP INDEX "Draft_seasonId_idx";
CREATE UNIQUE INDEX "Draft_seasonId_key" ON "Draft"("seasonId");
CREATE INDEX "Draft_leagueId_idx" ON "Draft"("leagueId");

-- A round cannot outlive its season, so its foreign key cascades as the draft's does.
ALTER TABLE "LeagueCompetitionRound" ALTER COLUMN "seasonId" SET NOT NULL;
ALTER TABLE "LeagueCompetitionRound" DROP CONSTRAINT "LeagueCompetitionRound_seasonId_fkey";
ALTER TABLE "LeagueCompetitionRound" ADD CONSTRAINT "LeagueCompetitionRound_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "LeagueSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE;
