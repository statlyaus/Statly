-- The draft always auto-picks when a pick clock runs out (owner decision, 2026-12-13), so the
-- league's auto-pick switch is gone. "autoPickRulesJson" held the same switch ({ enabled }) plus an
-- older strategy that auto-pick has ignored since 2026-12-12.
-- AlterTable
ALTER TABLE "LeagueSettings" DROP COLUMN "allowAutoPick",
DROP COLUMN "autoPickRulesJson";
