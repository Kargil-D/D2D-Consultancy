-- CreateEnum
CREATE TYPE "GatewayPaymentStatus" AS ENUM ('Pending', 'Success', 'Failed', 'Cancelled', 'Expired');

-- CreateEnum
CREATE TYPE "GatewayPaymentSource" AS ENUM ('Customer', 'Staff');

-- CreateTable
CREATE TABLE "payment_gateway_transactions" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT,
    "orderId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "paymentMethods" TEXT[],
    "customerName" TEXT NOT NULL,
    "customerPhone" TEXT NOT NULL,
    "customerEmail" TEXT NOT NULL,
    "customerCity" TEXT NOT NULL,
    "customerZip" TEXT NOT NULL,
    "status" "GatewayPaymentStatus" NOT NULL DEFAULT 'Pending',
    "source" "GatewayPaymentSource" NOT NULL,
    "createdByName" TEXT,
    "lastEmailedAt" TIMESTAMP(3),
    "gatewayUuid" TEXT,
    "paymentUrl" TEXT,
    "expiresAt" TIMESTAMP(3),
    "gatewayTransactionId" TEXT,
    "gatewayPaymentMode" TEXT,
    "gatewayPaymentChannel" TEXT,
    "responseCode" INTEGER,
    "responseMessage" TEXT,
    "rawResponse" JSONB,
    "customerPaymentId" TEXT,
    "createdDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedDate" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_gateway_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payment_gateway_transactions_orderId_key" ON "payment_gateway_transactions"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "payment_gateway_transactions_customerPaymentId_key" ON "payment_gateway_transactions"("customerPaymentId");

-- CreateIndex
CREATE INDEX "payment_gateway_transactions_bookingId_idx" ON "payment_gateway_transactions"("bookingId");

-- AddForeignKey
ALTER TABLE "payment_gateway_transactions" ADD CONSTRAINT "payment_gateway_transactions_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_gateway_transactions" ADD CONSTRAINT "payment_gateway_transactions_customerPaymentId_fkey" FOREIGN KEY ("customerPaymentId") REFERENCES "booking_customer_payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
