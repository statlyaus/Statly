-- Drop redundant unique constraint strictly subsumed by ("leagueId", "playerId")
DROP INDEX IF EXISTS "LeagueRosterPlayer_leagueId_memberId_playerId_key";

-- Drop low-selectivity global rank index on PreDraftQueue
DROP INDEX IF EXISTS "PreDraftQueue_rank_idx";

-- Add missing foreign-key indexes on hot roster, queue, matchup, notification, social, and trade outbox tables
CREATE INDEX "LeagueRosterPlayer_playerId_idx" ON "LeagueRosterPlayer"("playerId");
CREATE INDEX "LeagueRosterPlayer_memberId_idx" ON "LeagueRosterPlayer"("memberId");
CREATE INDEX "PreDraftQueue_memberId_idx" ON "PreDraftQueue"("memberId");
CREATE INDEX "PreDraftQueue_playerId_idx" ON "PreDraftQueue"("playerId");
CREATE INDEX "LeagueNotification_leagueId_seasonId_idx" ON "LeagueNotification"("leagueId", "seasonId");
CREATE INDEX "LeagueMatchup_winnerMemberId_idx" ON "LeagueMatchup"("winnerMemberId");
CREATE INDEX "SocialMessage_authorMemberId_idx" ON "SocialMessage"("authorMemberId");
CREATE INDEX "SocialPost_authorMemberId_idx" ON "SocialPost"("authorMemberId");
CREATE INDEX "SocialReply_authorMemberId_idx" ON "SocialReply"("authorMemberId");
CREATE INDEX "LeagueTradeOutboxEvent_offerId_idx" ON "LeagueTradeOutboxEvent"("offerId");
