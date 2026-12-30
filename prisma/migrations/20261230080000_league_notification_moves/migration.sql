-- Trade and waiver notices: a notification can point at a step in a trade or at a settled waiver claim.
-- AlterEnum
ALTER TYPE "LeagueNotificationKind" ADD VALUE 'TRADE';
ALTER TYPE "LeagueNotificationKind" ADD VALUE 'WAIVER';

-- AlterTable
ALTER TABLE "LeagueNotification" ADD COLUMN     "tradeEventId" TEXT,
ADD COLUMN     "waiverClaimId" TEXT;

-- CreateIndex
CREATE INDEX "LeagueNotification_tradeEventId_idx" ON "LeagueNotification"("tradeEventId");

-- CreateIndex
CREATE INDEX "LeagueNotification_waiverClaimId_idx" ON "LeagueNotification"("waiverClaimId");

-- CreateIndex
CREATE UNIQUE INDEX "LeagueNotification_recipientMemberId_tradeEventId_key" ON "LeagueNotification"("recipientMemberId", "tradeEventId");

-- CreateIndex
CREATE UNIQUE INDEX "LeagueNotification_recipientMemberId_waiverClaimId_key" ON "LeagueNotification"("recipientMemberId", "waiverClaimId");

-- AddForeignKey
ALTER TABLE "LeagueNotification" ADD CONSTRAINT "LeagueNotification_tradeEventId_fkey" FOREIGN KEY ("tradeEventId") REFERENCES "LeagueTradeEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeagueNotification" ADD CONSTRAINT "LeagueNotification_waiverClaimId_fkey" FOREIGN KEY ("waiverClaimId") REFERENCES "TeamAction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Every notice still points at exactly one source, now one of five.
ALTER TABLE "LeagueNotification" DROP CONSTRAINT "LeagueNotification_one_source_check";
ALTER TABLE "LeagueNotification" ADD CONSTRAINT "LeagueNotification_one_source_check" CHECK (num_nonnulls("postId", "replyId", "messageId", "tradeEventId", "waiverClaimId") = 1);
