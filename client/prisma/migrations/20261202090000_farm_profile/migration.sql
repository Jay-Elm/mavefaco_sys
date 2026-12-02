-- A farmer's public profile: where the farm is (barangay, town) and a short
-- note about it, both optional and written by the farmer. Shown on the
-- Farmers page and the farmer's own page.
ALTER TABLE "User" ADD COLUMN "farmLocation" TEXT;
ALTER TABLE "User" ADD COLUMN "farmAbout" TEXT;
