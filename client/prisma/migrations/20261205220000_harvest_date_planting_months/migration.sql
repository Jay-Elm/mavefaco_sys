-- A listing shows when it was harvested instead of a free-text keeping
-- note, and each crop has its best planting months instead of a per-listing
-- "Seasonal" tag.
ALTER TABLE "Product" ADD COLUMN "harvestedOn" DATE;
ALTER TABLE "Product" DROP COLUMN "storageNote";
ALTER TABLE "Product" DROP COLUMN "seasonal";
ALTER TABLE "CropType" ADD COLUMN "plantingMonths" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
