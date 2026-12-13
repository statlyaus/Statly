-- CreateEnum
CREATE TYPE "AflMatchStatus" AS ENUM ('scheduled', 'in_progress', 'final');

-- CreateTable
CREATE TABLE "AflMatch" (
    "matchUid" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "roundNumber" INTEGER NOT NULL,
    "homeTeam" TEXT NOT NULL,
    "awayTeam" TEXT NOT NULL,
    "venue" TEXT NOT NULL,
    "startTimeUtc" TIMESTAMP(3) NOT NULL,
    "status" "AflMatchStatus" NOT NULL,
    "confirmedByeTeamsJson" JSONB NOT NULL,
    "dataSource" TEXT NOT NULL DEFAULT 'footywire_fitzroy',
    "lastUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AflMatch_pkey" PRIMARY KEY ("matchUid")
);

-- CreateTable
CREATE TABLE "PlayerMatchStat" (
    "id" TEXT NOT NULL,
    "matchUid" TEXT NOT NULL,
    "footywirePlayerUid" TEXT NOT NULL,
    "playerId" TEXT,
    "season" INTEGER NOT NULL,
    "roundNumber" INTEGER NOT NULL,
    "team" TEXT NOT NULL,
    "teamAbbr" TEXT NOT NULL,
    "opposition" TEXT NOT NULL,
    "oppositionAbbr" TEXT NOT NULL,
    "playerName" TEXT NOT NULL,
    "statsJson" JSONB NOT NULL,
    "rawRowJson" JSONB,
    "disposals" INTEGER,
    "togPct" DOUBLE PRECISION,
    "sourceChecksum" TEXT NOT NULL,
    "dataSource" TEXT NOT NULL DEFAULT 'footywire_fitzroy',
    "lastUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlayerMatchStat_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AflMatch_season_roundNumber_idx" ON "AflMatch"("season", "roundNumber");

-- CreateIndex
CREATE INDEX "AflMatch_status_startTimeUtc_idx" ON "AflMatch"("status", "startTimeUtc");

-- CreateIndex
CREATE INDEX "AflMatch_startTimeUtc_idx" ON "AflMatch"("startTimeUtc");

-- CreateIndex
CREATE UNIQUE INDEX "PlayerMatchStat_matchUid_footywirePlayerUid_key" ON "PlayerMatchStat"("matchUid", "footywirePlayerUid");

-- CreateIndex
CREATE INDEX "PlayerMatchStat_season_roundNumber_idx" ON "PlayerMatchStat"("season", "roundNumber");

-- CreateIndex
CREATE INDEX "PlayerMatchStat_season_footywirePlayerUid_idx" ON "PlayerMatchStat"("season", "footywirePlayerUid");

-- CreateIndex
CREATE INDEX "PlayerMatchStat_playerId_season_roundNumber_idx" ON "PlayerMatchStat"("playerId", "season", "roundNumber");

-- CreateIndex
CREATE INDEX "PlayerMatchStat_matchUid_idx" ON "PlayerMatchStat"("matchUid");

-- AddForeignKey
ALTER TABLE "PlayerMatchStat" ADD CONSTRAINT "PlayerMatchStat_matchUid_fkey" FOREIGN KEY ("matchUid") REFERENCES "AflMatch"("matchUid") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerMatchStat" ADD CONSTRAINT "PlayerMatchStat_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;
