-- Optional screenshot of the customer's GCash receipt (private bucket path).
ALTER TABLE "Order" ADD COLUMN "gcashReceiptPath" TEXT;
