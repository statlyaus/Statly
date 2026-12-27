-- Every change to a live score, and the score as each quarter and break began, for the match page's graph (etl/liveScoreStore.ts). Display only.
CREATE TABLE "AflLiveScoreChange" (
    "matchUid" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "homePoints" INTEGER NOT NULL,
    "awayPoints" INTEGER NOT NULL,
    "homeGoals" INTEGER,
    "awayGoals" INTEGER,
    "clock" TEXT,
    "percentComplete" INTEGER NOT NULL,

    CONSTRAINT "AflLiveScoreChange_pkey" PRIMARY KEY ("matchUid", "at")
);

ALTER TABLE "AflLiveScoreChange" ADD CONSTRAINT "AflLiveScoreChange_matchUid_fkey" FOREIGN KEY ("matchUid") REFERENCES "AflMatch"("matchUid") ON DELETE CASCADE ON UPDATE CASCADE;
