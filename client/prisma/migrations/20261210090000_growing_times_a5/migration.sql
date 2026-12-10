-- Growing times for 3 more crops, from Department of Agriculture and
-- Agricultural Training Institute guides (days from planting to first
-- harvest). Only crops still without a growing time are filled, so figures
-- staff entered are kept. Fruit trees are left out on purpose: they bear
-- after years, past the 12-month forecast "what to plant now" ranks against.
UPDATE "CropType" SET "daysToHarvestMin" = 180, "daysToHarvestMax" = 180,
  "source" = 'DA, Mga Katutubong Gulay (Indigenous Vegetables) guide, High Value Crops Development Program: planted from runners or rhizomes, harvest from 6 months'
  WHERE "name" = 'Pako' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 180, "daysToHarvestMax" = 180,
  "source" = 'ATI Cordillera, SALT-4 (Small Agrofruit Livelihood Technology) brochure: papaya ready for harvest six months after planting'
  WHERE "name" = 'Papaya' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 180, "daysToHarvestMax" = 180,
  "source" = 'ATI Cordillera, SALT-4 (Small Agrofruit Livelihood Technology) brochure: papaya ready for harvest six months after planting (green papaya is the same crop picked unripe)'
  WHERE "name" = 'Green Papaya' AND "daysToHarvestMin" IS NULL;
