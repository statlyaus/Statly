-- AlterTable
ALTER TABLE "TippingCompMember" ADD COLUMN     "ownTips" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "TippingCompTip" (
    "id" TEXT NOT NULL,
    "compId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "matchUid" TEXT NOT NULL,
    "pickedClub" TEXT NOT NULL,
    "margin" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TippingCompTip_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TippingCompTip_userId_idx" ON "TippingCompTip"("userId");

-- CreateIndex
CREATE INDEX "TippingCompTip_matchUid_idx" ON "TippingCompTip"("matchUid");

-- CreateIndex
CREATE UNIQUE INDEX "TippingCompTip_compId_userId_matchUid_key" ON "TippingCompTip"("compId", "userId", "matchUid");

-- AddForeignKey
ALTER TABLE "TippingCompTip" ADD CONSTRAINT "TippingCompTip_compId_fkey" FOREIGN KEY ("compId") REFERENCES "TippingComp"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TippingCompTip" ADD CONSTRAINT "TippingCompTip_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TippingCompTip" ADD CONSTRAINT "TippingCompTip_matchUid_fkey" FOREIGN KEY ("matchUid") REFERENCES "AflMatch"("matchUid") ON DELETE RESTRICT ON UPDATE CASCADE;

