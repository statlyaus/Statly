-- The announced result of a season's Gauntlet, so that a corrected AFL score or a deleted account
-- cannot change it. Two new tables; no existing table, column or row changes, and the release before
-- this one never reads them, so this can be applied before the new code is deployed.

-- CreateTable
CREATE TABLE "TippingGauntletResult" (
    "season" INTEGER NOT NULL,
    "entrants" INTEGER NOT NULL,
    "leftAfter" JSONB NOT NULL,
    "fixture" JSONB NOT NULL,
    "results" JSONB NOT NULL,
    "announcedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TippingGauntletResult_pkey" PRIMARY KEY ("season")
);

-- CreateTable
CREATE TABLE "TippingGauntletWinner" (
    "id" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "userId" TEXT,
    "margin" INTEGER NOT NULL,
    "roundsSurvived" INTEGER NOT NULL,

    CONSTRAINT "TippingGauntletWinner_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TippingGauntletWinner_userId_idx" ON "TippingGauntletWinner"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "TippingGauntletWinner_season_userId_key" ON "TippingGauntletWinner"("season", "userId");

-- AddForeignKey
ALTER TABLE "TippingGauntletWinner" ADD CONSTRAINT "TippingGauntletWinner_season_fkey" FOREIGN KEY ("season") REFERENCES "TippingGauntletResult"("season") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TippingGauntletWinner" ADD CONSTRAINT "TippingGauntletWinner_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

