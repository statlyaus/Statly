-- Reply notices: a notification can point at a reply instead of a post.
-- AlterEnum
ALTER TYPE "LeagueNotificationKind" ADD VALUE 'REPLY';

-- AlterTable
ALTER TABLE "LeagueNotification" ADD COLUMN     "replyId" TEXT;

-- CreateIndex
CREATE INDEX "LeagueNotification_replyId_idx" ON "LeagueNotification"("replyId");

-- CreateIndex
CREATE UNIQUE INDEX "LeagueNotification_recipientMemberId_replyId_key" ON "LeagueNotification"("recipientMemberId", "replyId");

-- AddForeignKey
ALTER TABLE "LeagueNotification" ADD CONSTRAINT "LeagueNotification_replyId_fkey" FOREIGN KEY ("replyId") REFERENCES "SocialReply"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Every notice points at exactly one source.
ALTER TABLE "LeagueNotification" ADD CONSTRAINT "LeagueNotification_one_source_check" CHECK (num_nonnulls("postId", "replyId") = 1);
