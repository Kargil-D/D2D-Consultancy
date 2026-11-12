-- CreateEnum
CREATE TYPE "LeadType" AS ENUM ('Hot', 'Warm', 'Cold', 'QuotationSent', 'Won');

-- AlterTable
ALTER TABLE "leads"
  ADD COLUMN "leadType" "LeadType";
