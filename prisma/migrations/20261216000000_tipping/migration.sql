-- Tipping (docs/domain/tipping.md): comps, members and per-match tips. Scores are derived on read.
-- CreateEnum
CREATE TYPE "TippingMissedTipRule" AS ENUM ('AWAY', 'HOME', 'NONE');

-- CreateTable
CREATE TABLE "TippingComp" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "inviteCode" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "missedTip" "TippingMissedTipRule" NOT NULL DEFAULT 'AWAY',
    "perfectRoundBonus" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TippingComp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TippingCompMember" (
    "id" TEXT NOT NULL,
    "compId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TippingCompMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tip" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "matchUid" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "round" INTEGER NOT NULL,
    "pickedClub" TEXT NOT NULL,
    "margin" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tip_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TippingComp_inviteCode_key" ON "TippingComp"("inviteCode");

-- CreateIndex
CREATE INDEX "TippingComp_ownerId_idx" ON "TippingComp"("ownerId");

-- CreateIndex
CREATE INDEX "TippingComp_season_idx" ON "TippingComp"("season");

-- CreateIndex
CREATE INDEX "TippingCompMember_userId_idx" ON "TippingCompMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "TippingCompMember_compId_userId_key" ON "TippingCompMember"("compId", "userId");

-- CreateIndex
CREATE INDEX "Tip_season_round_idx" ON "Tip"("season", "round");

-- CreateIndex
CREATE INDEX "Tip_matchUid_idx" ON "Tip"("matchUid");

-- CreateIndex
CREATE INDEX "Tip_userId_season_idx" ON "Tip"("userId", "season");

-- CreateIndex
CREATE UNIQUE INDEX "Tip_userId_matchUid_key" ON "Tip"("userId", "matchUid");

-- AddForeignKey
ALTER TABLE "TippingComp" ADD CONSTRAINT "TippingComp_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TippingCompMember" ADD CONSTRAINT "TippingCompMember_compId_fkey" FOREIGN KEY ("compId") REFERENCES "TippingComp"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TippingCompMember" ADD CONSTRAINT "TippingCompMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tip" ADD CONSTRAINT "Tip_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tip" ADD CONSTRAINT "Tip_matchUid_fkey" FOREIGN KEY ("matchUid") REFERENCES "AflMatch"("matchUid") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Guards the commands also enforce, so a bad write fails at the database too.
ALTER TABLE "Tip" ADD CONSTRAINT "Tip_margin_range" CHECK ("margin" IS NULL OR ("margin" >= 0 AND "margin" <= 300));
ALTER TABLE "TippingComp" ADD CONSTRAINT "TippingComp_perfectRoundBonus_range" CHECK ("perfectRoundBonus" >= 0 AND "perfectRoundBonus" <= 9);
ALTER TABLE "TippingComp" ADD CONSTRAINT "TippingComp_name_length" CHECK (char_length("name") BETWEEN 1 AND 60);
ALTER TABLE "TippingCompMember" ADD CONSTRAINT "TippingCompMember_displayName_length" CHECK (char_length("displayName") BETWEEN 1 AND 40);
