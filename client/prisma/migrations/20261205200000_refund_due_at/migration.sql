-- When a GCash order became "refund due", so staff can see how long the
-- customer has waited and follow up with farmers who don't send the money
-- back. Refunds already due start counting from the order's last change.
ALTER TABLE "Order" ADD COLUMN "refundDueAt" TIMESTAMP(3);

UPDATE "Order" SET "refundDueAt" = "updatedAt" WHERE "paymentStatus" = 'refund_due';
