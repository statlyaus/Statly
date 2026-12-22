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
  draft_rows TEXT;
  round_rows TEXT;
  shared_seasons TEXT;
BEGIN
  SELECT string_agg(format('%s (league %s)', "id", "leagueId"), ', ' ORDER BY "id")
    INTO draft_rows FROM "Draft" WHERE "seasonId" IS NULL;
  SELECT string_agg(format('%s (league %s)', "id", "leagueId"), ', ' ORDER BY "id")
    INTO round_rows FROM "LeagueCompetitionRound" WHERE "seasonId" IS NULL;
  SELECT string_agg(format('season %s: drafts %s', "seasonId", drafts), '; ' ORDER BY "seasonId")
    INTO shared_seasons
    FROM (SELECT "seasonId", string_agg("id", ', ' ORDER BY "id") AS drafts FROM "Draft"
          WHERE "seasonId" IS NOT NULL GROUP BY "seasonId" HAVING COUNT(*) > 1) AS shared;
  IF draft_rows IS NOT NULL OR round_rows IS NOT NULL OR shared_seasons IS NOT NULL THEN
    RAISE EXCEPTION 'Season rollover: every draft and round needs a season, and a season has one draft. Drafts with no season (their league has no active season): %. Rounds with no season: %. Seasons with several drafts: %. Fix these rows, then run this migration again.',
      COALESCE(draft_rows, 'none'), COALESCE(round_rows, 'none'), COALESCE(shared_seasons, 'none');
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
