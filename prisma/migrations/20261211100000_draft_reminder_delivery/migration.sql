-- CreateEnum
CREATE TYPE "DraftReminderKind" AS ENUM ('DAY_BEFORE', 'STARTING_SOON');

-- AlterTable
ALTER TABLE "Draft" ADD COLUMN     "remindersEnabled" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "DraftReminderDelivery" (
    "id" TEXT NOT NULL,
    "leagueId" TEXT NOT NULL,
    "seasonId" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "kind" "DraftReminderKind" NOT NULL,
    "draftStartAt" TIMESTAMP(3) NOT NULL,
    "socialMessageId" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DraftReminderDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DraftReminderDelivery_leagueId_seasonId_idx" ON "DraftReminderDelivery"("leagueId", "seasonId");

-- CreateIndex
CREATE UNIQUE INDEX "DraftReminderDelivery_draftId_kind_draftStartAt_key" ON "DraftReminderDelivery"("draftId", "kind", "draftStartAt");

-- AddForeignKey
ALTER TABLE "DraftReminderDelivery" ADD CONSTRAINT "DraftReminderDelivery_leagueId_fkey" FOREIGN KEY ("leagueId") REFERENCES "League"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DraftReminderDelivery" ADD CONSTRAINT "DraftReminderDelivery_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "LeagueSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DraftReminderDelivery" ADD CONSTRAINT "DraftReminderDelivery_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "Draft"("id") ON DELETE CASCADE ON UPDATE CASCADE;

