-- Owner decision 2026-12-12: remove the "Weekly reset" waiver rule. WEEKLY never reset anything; the
-- waiver run treated it as no system at all. Every non-FAAB league is now ROLLING (priority order).
-- Rollback: recreate "WaiverRule" with ('WEEKLY', 'ROLLING') the same way and restore the WEEKLY
-- default; the leagues moved here cannot be told apart afterwards, which is intended.

-- Move existing leagues off WEEKLY.
UPDATE "LeagueSettings" SET "waiverRule" = 'ROLLING' WHERE "waiverRule" = 'WEEKLY';

-- AlterEnum: PostgreSQL cannot drop an enum value, so swap in a type without it.
ALTER TABLE "LeagueSettings" ALTER COLUMN "waiverRule" DROP DEFAULT;
ALTER TYPE "WaiverRule" RENAME TO "WaiverRule_old";
CREATE TYPE "WaiverRule" AS ENUM ('ROLLING');
ALTER TABLE "LeagueSettings" ALTER COLUMN "waiverRule" TYPE "WaiverRule" USING ("waiverRule"::text::"WaiverRule");
DROP TYPE "WaiverRule_old";
ALTER TABLE "LeagueSettings" ALTER COLUMN "waiverRule" SET DEFAULT 'ROLLING';
