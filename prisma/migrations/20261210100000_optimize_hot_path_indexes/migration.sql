-- Drop redundant non-unique indexes that are strict leading prefixes of existing unique/composite indexes
DROP INDEX IF EXISTS "LeagueMember_leagueId_idx";
DROP INDEX IF EXISTS "Draft_leagueId_idx";
DROP INDEX IF EXISTS "Draft_leagueId_status_idx";
DROP INDEX IF EXISTS "DraftWatchlist_draftId_memberId_idx";
DROP INDEX IF EXISTS "PreDraftQueue_draftId_memberId_idx";
DROP INDEX IF EXISTS "Pick_draftId_idx";

-- Add missing hot-path indexes for 5-minute trade cron and 1-second outbox pollers
CREATE INDEX "SocialOutboxEvent_status_lockedBy_idx" ON "SocialOutboxEvent"("status", "lockedBy");
CREATE INDEX "LeagueTradeThread_status_reviewEndsAt_idx" ON "LeagueTradeThread"("status", "reviewEndsAt");
CREATE INDEX "LeagueTradeOutboxEvent_status_lockedBy_idx" ON "LeagueTradeOutboxEvent"("status", "lockedBy");
