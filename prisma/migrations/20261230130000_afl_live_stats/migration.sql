-- In-play player stats for display only (etl/liveStats.ts). Final stats stay in "PlayerMatchStat".
CREATE TABLE "AflLiveStats" (
    "matchUid" TEXT NOT NULL,
    "playersJson" JSONB NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AflLiveStats_pkey" PRIMARY KEY ("matchUid")
);

ALTER TABLE "AflLiveStats" ADD CONSTRAINT "AflLiveStats_matchUid_fkey" FOREIGN KEY ("matchUid") REFERENCES "AflMatch"("matchUid") ON DELETE CASCADE ON UPDATE CASCADE;
