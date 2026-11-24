-- CreateTable
CREATE TABLE "quotation_destinations" (
    "id" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "destinationId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quotation_destinations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "quotation_destinations_destinationId_idx" ON "quotation_destinations"("destinationId");

-- CreateIndex
CREATE UNIQUE INDEX "quotation_destinations_quotationId_destinationId_key" ON "quotation_destinations"("quotationId", "destinationId");

-- AddForeignKey
ALTER TABLE "quotation_destinations" ADD CONSTRAINT "quotation_destinations_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "quotations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotation_destinations" ADD CONSTRAINT "quotation_destinations_destinationId_fkey" FOREIGN KEY ("destinationId") REFERENCES "destinations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill: every existing quotation's single destination becomes its first (primary) entry.
INSERT INTO "quotation_destinations" ("id", "quotationId", "destinationId", "sortOrder")
SELECT gen_random_uuid()::text, q."id", q."destinationId", 0
FROM "quotations" q;
