-- Tipping side-games: The Gauntlet (survival, no club reuse) and once-per-season Joker round (2x points).

-- AlterTable
ALTER TABLE "TippingComp" ADD COLUMN "jokerEnabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "TippingGauntletPick" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "round" INTEGER NOT NULL,
    "matchUid" TEXT NOT NULL,
    "pickedClub" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TippingGauntletPick_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TippingJokerRound" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "round" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TippingJokerRound_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TippingGauntletPick_userId_season_round_key" ON "TippingGauntletPick"("userId", "season", "round");

-- CreateIndex
CREATE UNIQUE INDEX "TippingGauntletPick_userId_season_pickedClub_key" ON "TippingGauntletPick"("userId", "season", "pickedClub");

-- CreateIndex
CREATE INDEX "TippingGauntletPick_season_round_idx" ON "TippingGauntletPick"("season", "round");

-- CreateIndex
CREATE INDEX "TippingGauntletPick_userId_season_idx" ON "TippingGauntletPick"("userId", "season");

-- CreateIndex
CREATE UNIQUE INDEX "TippingJokerRound_userId_season_key" ON "TippingJokerRound"("userId", "season");

-- CreateIndex
CREATE INDEX "TippingJokerRound_season_round_idx" ON "TippingJokerRound"("season", "round");

-- AddForeignKey
ALTER TABLE "TippingGauntletPick" ADD CONSTRAINT "TippingGauntletPick_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TippingGauntletPick" ADD CONSTRAINT "TippingGauntletPick_matchUid_fkey" FOREIGN KEY ("matchUid") REFERENCES "AflMatch"("matchUid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TippingJokerRound" ADD CONSTRAINT "TippingJokerRound_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
