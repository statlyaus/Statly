-- AlterTable
ALTER TABLE "LeagueSettings" ADD COLUMN "keeperCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "keeperLockAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Pick" ADD COLUMN "isKeeper" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "LeaguePriorRosterPlayer" (
    "id" TEXT NOT NULL,
    "leagueId" TEXT NOT NULL,
    "seasonId" TEXT NOT NULL,
    "sourceSeasonId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeaguePriorRosterPlayer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeagueKeeper" (
    "id" TEXT NOT NULL,
    "leagueId" TEXT NOT NULL,
    "seasonId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "lockedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LeagueKeeper_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LeaguePriorRosterPlayer_leagueId_seasonId_memberId_idx" ON "LeaguePriorRosterPlayer"("leagueId", "seasonId", "memberId");

-- CreateIndex
CREATE INDEX "LeaguePriorRosterPlayer_memberId_idx" ON "LeaguePriorRosterPlayer"("memberId");

-- CreateIndex
CREATE INDEX "LeaguePriorRosterPlayer_playerId_idx" ON "LeaguePriorRosterPlayer"("playerId");

-- CreateIndex
CREATE UNIQUE INDEX "LeaguePriorRosterPlayer_leagueId_seasonId_playerId_key" ON "LeaguePriorRosterPlayer"("leagueId", "seasonId", "playerId");

-- CreateIndex
CREATE INDEX "LeagueKeeper_leagueId_seasonId_memberId_idx" ON "LeagueKeeper"("leagueId", "seasonId", "memberId");

-- CreateIndex
CREATE INDEX "LeagueKeeper_memberId_idx" ON "LeagueKeeper"("memberId");

-- CreateIndex
CREATE INDEX "LeagueKeeper_playerId_idx" ON "LeagueKeeper"("playerId");

-- CreateIndex
CREATE UNIQUE INDEX "LeagueKeeper_leagueId_seasonId_playerId_key" ON "LeagueKeeper"("leagueId", "seasonId", "playerId");

-- AddForeignKey
ALTER TABLE "LeaguePriorRosterPlayer" ADD CONSTRAINT "LeaguePriorRosterPlayer_leagueId_fkey" FOREIGN KEY ("leagueId") REFERENCES "League"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaguePriorRosterPlayer" ADD CONSTRAINT "LeaguePriorRosterPlayer_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "LeagueSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaguePriorRosterPlayer" ADD CONSTRAINT "LeaguePriorRosterPlayer_sourceSeasonId_fkey" FOREIGN KEY ("sourceSeasonId") REFERENCES "LeagueSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaguePriorRosterPlayer" ADD CONSTRAINT "LeaguePriorRosterPlayer_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "LeagueMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaguePriorRosterPlayer" ADD CONSTRAINT "LeaguePriorRosterPlayer_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeagueKeeper" ADD CONSTRAINT "LeagueKeeper_leagueId_fkey" FOREIGN KEY ("leagueId") REFERENCES "League"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeagueKeeper" ADD CONSTRAINT "LeagueKeeper_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "LeagueSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeagueKeeper" ADD CONSTRAINT "LeagueKeeper_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "LeagueMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeagueKeeper" ADD CONSTRAINT "LeagueKeeper_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;
