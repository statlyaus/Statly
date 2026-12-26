-- CreateTable
CREATE TABLE "DraftPickOwnership" (
    "id" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "originalSlot" INTEGER NOT NULL,
    "ownerMemberId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DraftPickOwnership_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DraftPickOwnership_draftId_ownerMemberId_idx" ON "DraftPickOwnership"("draftId", "ownerMemberId");

-- CreateIndex
CREATE INDEX "DraftPickOwnership_ownerMemberId_idx" ON "DraftPickOwnership"("ownerMemberId");

-- CreateIndex
CREATE UNIQUE INDEX "DraftPickOwnership_draftId_round_originalSlot_key" ON "DraftPickOwnership"("draftId", "round", "originalSlot");

-- AddForeignKey
ALTER TABLE "DraftPickOwnership" ADD CONSTRAINT "DraftPickOwnership_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "Draft"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DraftPickOwnership" ADD CONSTRAINT "DraftPickOwnership_ownerMemberId_fkey" FOREIGN KEY ("ownerMemberId") REFERENCES "LeagueMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;
