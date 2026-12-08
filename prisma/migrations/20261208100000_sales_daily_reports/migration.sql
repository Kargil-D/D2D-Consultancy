-- CreateEnum
CREATE TYPE "LeadCallStatus" AS ENUM ('Quoted', 'FollowUp', 'NotReachable', 'Converted', 'NotInterested');

-- CreateEnum
CREATE TYPE "LeadQuality" AS ENUM ('Hot', 'Warm', 'Cold');

-- AlterEnum
ALTER TYPE "AdminModule" ADD VALUE 'SalesReports';

-- CreateTable
CREATE TABLE "lead_daily_updates" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "callStatus" "LeadCallStatus" NOT NULL,
    "quality" "LeadQuality" NOT NULL,
    "quotationSent" BOOLEAN NOT NULL DEFAULT false,
    "travelMonth" TEXT,
    "budgetPerPerson" INTEGER,
    "nextFollowUpDate" DATE,
    "remarks" TEXT NOT NULL,
    "createdDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedDate" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lead_daily_updates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_daily_reports" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "remarks" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedDate" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sales_daily_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_day_reviews" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "comments" TEXT NOT NULL DEFAULT '',
    "reviewedBy" TEXT NOT NULL,
    "reviewedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sales_day_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "lead_daily_updates_userId_date_idx" ON "lead_daily_updates"("userId", "date");

-- CreateIndex
CREATE INDEX "lead_daily_updates_date_idx" ON "lead_daily_updates"("date");

-- CreateIndex
CREATE UNIQUE INDEX "lead_daily_updates_leadId_userId_date_key" ON "lead_daily_updates"("leadId", "userId", "date");

-- CreateIndex
CREATE INDEX "sales_daily_reports_date_idx" ON "sales_daily_reports"("date");

-- CreateIndex
CREATE UNIQUE INDEX "sales_daily_reports_userId_date_key" ON "sales_daily_reports"("userId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "sales_day_reviews_date_key" ON "sales_day_reviews"("date");

-- AddForeignKey
ALTER TABLE "lead_daily_updates" ADD CONSTRAINT "lead_daily_updates_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_daily_updates" ADD CONSTRAINT "lead_daily_updates_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_daily_reports" ADD CONSTRAINT "sales_daily_reports_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

