-- A tipping comp renewed for the next season links back to the comp it continues from.
-- Unique: a comp is renewed at most once. Deleting the earlier comp keeps the renewal.

-- AlterTable
ALTER TABLE "TippingComp" ADD COLUMN     "renewedFromCompId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "TippingComp_renewedFromCompId_key" ON "TippingComp"("renewedFromCompId");

-- AddForeignKey
ALTER TABLE "TippingComp" ADD CONSTRAINT "TippingComp_renewedFromCompId_fkey" FOREIGN KEY ("renewedFromCompId") REFERENCES "TippingComp"("id") ON DELETE SET NULL ON UPDATE CASCADE;
