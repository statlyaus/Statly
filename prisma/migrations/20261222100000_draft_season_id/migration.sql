-- Season scope for drafts and competition rounds, ahead of season rollover (expand step). A league
-- has had one season so far, so a draft and the competition rounds were read by league alone. A
-- league that starts a new season keeps last season's draft and rounds as history, so readers must
-- pick the active season's. Draft gets a nullable "seasonId" backfilled to the league's active
-- season; competition rounds already have one, and any round still without it is backfilled too.
-- Draft."leagueId" stays unique and both columns stay nullable until the rollover change.

-- AlterTable
ALTER TABLE "Draft" ADD COLUMN "seasonId" TEXT;

-- Backfill: the league's active season. Every league has one (20261108140000_fantasy_season_scope)
-- and no league has ever had a second season, so it is the season every existing draft belongs to.
UPDATE "Draft" AS d SET "seasonId" = l."activeSeasonId"
FROM "League" AS l WHERE l."id" = d."leagueId" AND d."seasonId" IS NULL;

UPDATE "LeagueCompetitionRound" AS r SET "seasonId" = l."activeSeasonId"
FROM "League" AS l WHERE l."id" = r."leagueId" AND r."seasonId" IS NULL;

DO $$
DECLARE
  missing_drafts INTEGER;
  missing_rounds INTEGER;
BEGIN
  SELECT COUNT(*) INTO missing_drafts FROM "Draft" WHERE "seasonId" IS NULL;
  SELECT COUNT(*) INTO missing_rounds FROM "LeagueCompetitionRound" WHERE "seasonId" IS NULL;
  IF missing_drafts > 0 OR missing_rounds > 0 THEN
    RAISE NOTICE 'Draft season scope: % Draft and % LeagueCompetitionRound rows have no season (league without an active season)',
      missing_drafts, missing_rounds;
  END IF;
END $$;

-- CreateIndex
CREATE INDEX "Draft_seasonId_idx" ON "Draft"("seasonId");

-- AddForeignKey
ALTER TABLE "Draft" ADD CONSTRAINT "Draft_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "LeagueSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE;
