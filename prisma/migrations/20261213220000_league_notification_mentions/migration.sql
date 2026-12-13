-- Mention notices: a notification can point at a league chat message that names the member.
-- AlterEnum
ALTER TYPE "LeagueNotificationKind" ADD VALUE 'MENTION';

-- AlterTable
ALTER TABLE "LeagueNotification" ADD COLUMN     "messageId" TEXT;

-- CreateIndex
CREATE INDEX "LeagueNotification_messageId_idx" ON "LeagueNotification"("messageId");

-- CreateIndex
CREATE UNIQUE INDEX "LeagueNotification_recipientMemberId_messageId_key" ON "LeagueNotification"("recipientMemberId", "messageId");

-- AddForeignKey
ALTER TABLE "LeagueNotification" ADD CONSTRAINT "LeagueNotification_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "SocialMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Every notice still points at exactly one source, now one of three.
ALTER TABLE "LeagueNotification" DROP CONSTRAINT "LeagueNotification_one_source_check";
ALTER TABLE "LeagueNotification" ADD CONSTRAINT "LeagueNotification_one_source_check" CHECK (num_nonnulls("postId", "replyId", "messageId") = 1);
