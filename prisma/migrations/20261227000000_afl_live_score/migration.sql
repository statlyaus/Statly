-- In-play scores for display only (etl/liveScores.ts). Official results stay in "AflMatchResult".
CREATE TABLE "AflLiveScore" (
    "matchUid" TEXT NOT NULL,
    "homePoints" INTEGER NOT NULL,
    "awayPoints" INTEGER NOT NULL,
    "homeGoals" INTEGER,
    "awayGoals" INTEGER,
    "clock" TEXT,
    "percentComplete" INTEGER NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AflLiveScore_pkey" PRIMARY KEY ("matchUid")
);

ALTER TABLE "AflLiveScore" ADD CONSTRAINT "AflLiveScore_matchUid_fkey" FOREIGN KEY ("matchUid") REFERENCES "AflMatch"("matchUid") ON DELETE CASCADE ON UPDATE CASCADE;
