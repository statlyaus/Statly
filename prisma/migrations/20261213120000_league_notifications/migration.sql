-- In-app league notifications: one row per recipient and post (announcements, trade talk, board posts).
-- CreateEnum
CREATE TYPE "LeagueNotificationKind" AS ENUM ('ANNOUNCEMENT', 'TRADE_TALK', 'BOARD_POST');

-- CreateTable
CREATE TABLE "LeagueNotification" (
    "id" TEXT NOT NULL,
    "leagueId" TEXT NOT NULL,
    "seasonId" TEXT NOT NULL,
    "recipientMemberId" TEXT NOT NULL,
    "kind" "LeagueNotificationKind" NOT NULL,
    "postId" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeagueNotification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LeagueNotification_recipientMemberId_seasonId_readAt_create_idx" ON "LeagueNotification"("recipientMemberId", "seasonId", "readAt", "createdAt");

-- CreateIndex
CREATE INDEX "LeagueNotification_postId_idx" ON "LeagueNotification"("postId");

-- CreateIndex
CREATE UNIQUE INDEX "LeagueNotification_recipientMemberId_postId_key" ON "LeagueNotification"("recipientMemberId", "postId");

-- AddForeignKey
ALTER TABLE "LeagueNotification" ADD CONSTRAINT "LeagueNotification_leagueId_fkey" FOREIGN KEY ("leagueId") REFERENCES "League"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeagueNotification" ADD CONSTRAINT "LeagueNotification_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "LeagueSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeagueNotification" ADD CONSTRAINT "LeagueNotification_recipientMemberId_fkey" FOREIGN KEY ("recipientMemberId") REFERENCES "LeagueMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeagueNotification" ADD CONSTRAINT "LeagueNotification_postId_fkey" FOREIGN KEY ("postId") REFERENCES "SocialPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

