-- AlterTable
ALTER TABLE "LeaguePriorRosterPlayer"
ALTER COLUMN "memberId" DROP NOT NULL,
ADD COLUMN "migrationSlotId" TEXT;

-- Enforce that every prior-roster row targets either a joined member or an unclaimed migration slot.
ALTER TABLE "LeaguePriorRosterPlayer"
ADD CONSTRAINT "LeaguePriorRosterPlayer_owner_check"
CHECK (
    ("memberId" IS NOT NULL AND "migrationSlotId" IS NULL)
    OR ("memberId" IS NULL AND "migrationSlotId" IS NOT NULL)
);

-- CreateIndex
CREATE INDEX "LeaguePriorRosterPlayer_leagueId_seasonId_migrationSlotId_idx" ON "LeaguePriorRosterPlayer"("leagueId", "seasonId", "migrationSlotId");

-- CreateIndex
CREATE INDEX "LeaguePriorRosterPlayer_migrationSlotId_idx" ON "LeaguePriorRosterPlayer"("migrationSlotId");

-- AddForeignKey
ALTER TABLE "LeaguePriorRosterPlayer" ADD CONSTRAINT "LeaguePriorRosterPlayer_migrationSlotId_fkey" FOREIGN KEY ("migrationSlotId") REFERENCES "LeagueMigrationSlot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
