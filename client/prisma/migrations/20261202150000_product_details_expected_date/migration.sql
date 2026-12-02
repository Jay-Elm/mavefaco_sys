-- Evaluators' suggestions, round 3: optional product details the farmer
-- sets (seasonal tag, how long it keeps, minimum order) and the date the
-- farmer expects an order to be ready or delivered.
ALTER TABLE "Product" ADD COLUMN "seasonal" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Product" ADD COLUMN "storageNote" TEXT;
ALTER TABLE "Product" ADD COLUMN "minOrder" DOUBLE PRECISION;

ALTER TABLE "Order" ADD COLUMN "expectedOn" DATE;
