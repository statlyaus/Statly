-- Composite hot-path indexes for draft room incremental pick polling, auto-pick queue lookup, and watchlist ordering
CREATE INDEX "Pick_draftId_madeAt_idx" ON "Pick"("draftId", "madeAt");
CREATE INDEX "PreDraftQueue_draftId_memberId_rank_idx" ON "PreDraftQueue"("draftId", "memberId", "rank");
CREATE INDEX "DraftWatchlist_draftId_memberId_priority_idx" ON "DraftWatchlist"("draftId", "memberId", "priority");
