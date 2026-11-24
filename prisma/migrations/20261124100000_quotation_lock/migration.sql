-- AlterTable
ALTER TABLE "quotations"
  ADD COLUMN "isLocked" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "lockedAt" TIMESTAMP(3),
  ADD COLUMN "lockedBy" TEXT,
  ADD COLUMN "unlockRequestedAt" TIMESTAMP(3),
  ADD COLUMN "unlockRequestedBy" TEXT;
