-- Pre-membership placeholder teams ("Ghost Teams") for commissioners migrating an existing league.
-- LeagueMember.userId remains strictly non-null; a LeagueMember is created atomically when a manager
-- claims an UNCLAIMED LeagueMigrationSlot.

-- CreateEnum
CREATE TYPE "MigrationSlotStatus" AS ENUM ('UNCLAIMED', 'CLAIMED', 'REMOVED');

-- CreateEnum
CREATE TYPE "MigrationLegacyBadge" AS ENUM ('REIGNING_PREMIER', 'WOODEN_SPOON');

-- CreateTable
CREATE TABLE "LeagueMigrationSlot" (
    "id" TEXT NOT NULL,
    "leagueId" TEXT NOT NULL,
    "teamName" TEXT NOT NULL,
    "placeholderCoach" TEXT,
    "prevFinishRank" INTEGER,
    "legacyBadge" "MigrationLegacyBadge",
    "status" "MigrationSlotStatus" NOT NULL DEFAULT 'UNCLAIMED',
    "claimedByMemberId" TEXT,
    "claimedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeagueMigrationSlot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LeagueMigrationSlot_claimedByMemberId_key" ON "LeagueMigrationSlot"("claimedByMemberId");

-- CreateIndex
CREATE INDEX "LeagueMigrationSlot_leagueId_status_idx" ON "LeagueMigrationSlot"("leagueId", "status");

-- AddForeignKey
ALTER TABLE "LeagueMigrationSlot" ADD CONSTRAINT "LeagueMigrationSlot_leagueId_fkey" FOREIGN KEY ("leagueId") REFERENCES "League"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeagueMigrationSlot" ADD CONSTRAINT "LeagueMigrationSlot_claimedByMemberId_fkey" FOREIGN KEY ("claimedByMemberId") REFERENCES "LeagueMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Database-level invariants matching application validation.
ALTER TABLE "LeagueMigrationSlot" ADD CONSTRAINT "LeagueMigrationSlot_teamName_length" CHECK (char_length("teamName") BETWEEN 3 AND 30);
ALTER TABLE "LeagueMigrationSlot" ADD CONSTRAINT "LeagueMigrationSlot_placeholderCoach_length" CHECK ("placeholderCoach" IS NULL OR char_length("placeholderCoach") BETWEEN 1 AND 40);
ALTER TABLE "LeagueMigrationSlot" ADD CONSTRAINT "LeagueMigrationSlot_prevFinishRank_range" CHECK ("prevFinishRank" IS NULL OR ("prevFinishRank" >= 1 AND "prevFinishRank" <= 20));
ALTER TABLE "LeagueMigrationSlot" ADD CONSTRAINT "LeagueMigrationSlot_claim_consistency" CHECK (("status" = 'CLAIMED') = ("claimedByMemberId" IS NOT NULL));
