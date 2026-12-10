-- Growing times researched for 33 crops that had none (DA Tabaco had no
-- records; owner's request 2026-12-11). Most official source first: DA, ATI,
-- BPI and DOST-PCAARRD guides, then Philippine research, then foreign extension
-- and FAO, then Philippine farm press; 'Approximate' marks crops with no
-- Philippine source. Pao Galiang is left out: which crop it is is unclear.
-- Planting months, where a source gives them, come from the DA Bicol planting
-- calendar (Guiya sa Gulay, 2021; eastern and western Albay together; cool-
-- climate crops in the cooler months, November to February).
-- Only crops still without a growing time (or planting months) are filled, so
-- figures staff entered are kept.
UPDATE "CropType" SET "daysToHarvestMin" = 45, "daysToHarvestMax" = 60, "source" = 'DA-BPI Radish Seed Production Guide: the common 60-days variety reaches marketable size within 60 days of emergence; a Bukidnon trial harvested at 45 days (from sowing)'
  WHERE "name" = 'Labanos' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "plantingMonths" = ARRAY[1, 2, 11, 12]
  WHERE "name" = 'Labanos' AND cardinality("plantingMonths") = 0;
UPDATE "CropType" SET "daysToHarvestMin" = 150, "daysToHarvestMax" = 180, "source" = 'Gabi-fish culture guidance (Philstar, 2010): harvest can start after 5 months; DA-BPI Gabi Production Guide: upland gabi matures earlier than lowland'
  WHERE "name" = 'Gabi' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 120, "daysToHarvestMax" = 180, "source" = 'Manila Bulletin planting calendar: 4-5 months; FAO EcoCrop: tubers from 150 days (from sowing)'
  WHERE "name" = 'Singkamas' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 240, "daysToHarvestMax" = 365, "source" = 'Lesser yam study, Northern Philippines (2023, FAO AGRIS): most varieties mature in about 8 months; DOST-PCAARRD iVeg (Leyte): harvestable 1 year after planting'
  WHERE "name" = 'Tugui' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 50, "daysToHarvestMax" = 70, "source" = 'Approximate, no Philippine figure found. Texas A&M AgriLife Extension: Chinese cabbage 50-70 days direct-seeded, 35-50 after transplanting'
  WHERE "name" = 'Pechay Baguio' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "plantingMonths" = ARRAY[1, 2, 11, 12]
  WHERE "name" = 'Pechay Baguio' AND cardinality("plantingMonths") = 0;
UPDATE "CropType" SET "daysToHarvestMin" = 30, "daysToHarvestMax" = 50, "source" = 'Approximate, no Philippine figure found. University of Maryland and University of Wisconsin extension: 28-55 days from seed'
  WHERE "name" = 'Spinach' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "plantingMonths" = ARRAY[1, 2, 11, 12]
  WHERE "name" = 'Spinach' AND cardinality("plantingMonths") = 0;
UPDATE "CropType" SET "daysToHarvestMin" = 60, "daysToHarvestMax" = 90, "source" = 'UPLB foliage production trial (FAO AGRIS): leaves cut from 60 days after transplanting; from branch cuttings (DA-BPI guide) a full tree takes 6-8 months'
  WHERE "name" = 'Malunggay' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 120, "daysToHarvestMax" = 180, "source" = 'DOST-PCAARRD iVeg (Bohol): harvestable 6 months after planting; Manila Bulletin: 120-150 days'
  WHERE "name" = 'Sayote' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 50, "daysToHarvestMax" = 55, "source" = 'ATI CALABARZON, Baby Corn leaflet: harvest 50-55 days after planting'
  WHERE "name" = 'Young Corn' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 90, "daysToHarvestMax" = 120, "source" = 'DOST-PCAARRD iVeg (Iloilo): harvestable 3 months after planting; NParks Singapore: about 4 months'
  WHERE "name" = 'Kundol' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 90, "daysToHarvestMax" = 110, "source" = 'ATI Region 2, Peanut IEC (2025), with DA RFO 2 guides: recommended varieties mature in 90 (dry season) to 100 days (wet season); Enrile traditional types in 105 days'
  WHERE "name" = 'Peanut' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 75, "daysToHarvestMax" = 90, "source" = 'Manila Bulletin, A beginner''s guide to growing sigarilyas (2021): pods 75-90 days after planting; University of Guam: 60-90 days'
  WHERE "name" = 'Sigarilyas' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "plantingMonths" = ARRAY[2, 3, 4, 5, 6]
  WHERE "name" = 'Sigarilyas' AND cardinality("plantingMonths") = 0;
UPDATE "CropType" SET "daysToHarvestMin" = 60, "daysToHarvestMax" = 90, "source" = 'DOST-PCAARRD iVeg: harvestable 2 months after planting (Bukidnon) to 3 months (Siquijor)'
  WHERE "name" = 'Patani' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "plantingMonths" = ARRAY[1, 2, 3, 4, 5, 6, 11, 12]
  WHERE "name" = 'Patani' AND cardinality("plantingMonths") = 0;
UPDATE "CropType" SET "daysToHarvestMin" = 120, "daysToHarvestMax" = 135, "source" = 'DOST-PCAARRD iVeg (Iloilo): harvestable 4 months after planting; a Philippine planting-date study had the best yields from April-June planting'
  WHERE "name" = 'Kadios' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "plantingMonths" = ARRAY[4, 5, 6]
  WHERE "name" = 'Kadios' AND cardinality("plantingMonths") = 0;
UPDATE "CropType" SET "daysToHarvestMin" = 60, "daysToHarvestMax" = 75, "source" = 'Manila Bulletin planting calendars: tender pods 60-75 days, about 2 months from sowing; US National Academies: pods within 60 days'
  WHERE "name" = 'Paayap' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 90, "daysToHarvestMax" = 100, "source" = 'DA RFO 2, Snap Beans Production Guide: dry pods (seed) harvested 90-100 days from sowing; kidney bean is the same species'
  WHERE "name" = 'Kidney Beans' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "plantingMonths" = ARRAY[1, 2, 11, 12]
  WHERE "name" = 'Kidney Beans' AND cardinality("plantingMonths") = 0;
UPDATE "CropType" SET "daysToHarvestMin" = 60, "daysToHarvestMax" = 70, "source" = 'DA RFO 2, Snap Beans Production Guide: pole snap beans harvested 60-70 days after planting; ATI Cordillera lists Kentucky Wonder as a pole variety'
  WHERE "name" = 'Wonder Beans' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "plantingMonths" = ARRAY[1, 2, 11, 12]
  WHERE "name" = 'Wonder Beans' AND cardinality("plantingMonths") = 0;
UPDATE "CropType" SET "daysToHarvestMin" = 75, "daysToHarvestMax" = 90, "source" = 'DOST-PCAARRD iVeg (Zamboanga del Norte): onion leaves harvestable 3 months after planting'
  WHERE "name" = 'Spring Onion' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "plantingMonths" = ARRAY[1, 2, 3, 12]
  WHERE "name" = 'Spring Onion' AND cardinality("plantingMonths") = 0;
UPDATE "CropType" SET "daysToHarvestMin" = 75, "daysToHarvestMax" = 90, "source" = 'DOST-PCAARRD iVeg (Nueva Ecija, Danggo shallot): harvestable 3 months after planting; PROSEA: tops fall 7-10 weeks after planting'
  WHERE "name" = 'Sibuyas Tagalog' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "plantingMonths" = ARRAY[1, 2, 3, 12]
  WHERE "name" = 'Sibuyas Tagalog' AND cardinality("plantingMonths") = 0;
UPDATE "CropType" SET "daysToHarvestMin" = 100, "daysToHarvestMax" = 120, "source" = 'Approximate, no Philippine figure found. University of Maryland Extension: generally 100-120 days after planting; small leeks from 60'
  WHERE "name" = 'Leeks' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "plantingMonths" = ARRAY[1, 2, 11, 12]
  WHERE "name" = 'Leeks' AND cardinality("plantingMonths") = 0;
UPDATE "CropType" SET "daysToHarvestMin" = 210, "daysToHarvestMax" = 300, "source" = 'Approximate, no Philippine figure found. Kerala Agricultural University: turmeric 7-10 months by variety'
  WHERE "name" = 'Luyang Dilaw' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 90, "daysToHarvestMax" = 120, "source" = 'Manila Bulletin planting calendar: first cut 90 days after planting, then every 50 days; India National Horticulture Board: 4-6 months when grown for oil'
  WHERE "name" = 'Tanglad' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 60, "daysToHarvestMax" = 90, "source" = 'Manila Bulletin planting calendar: 60-90 days from planting, young leaves earlier'
  WHERE "name" = 'Basil' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 75, "daysToHarvestMax" = 90, "source" = 'ATI Region 7, Watermelon Production Guide: fruit ready 35-40 days after pollination; Manila Bulletin: 80-90 days after transplanting'
  WHERE "name" = 'Watermelon' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 70, "daysToHarvestMax" = 85, "source" = 'Known-You Seed, Emerald Green muskmelon (Agriculture magazine, 2021): matures 70-75 days from sowing'
  WHERE "name" = 'Melon' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 75, "daysToHarvestMax" = 90, "source" = 'Approximate, no Philippine figure found. Oklahoma State and Clemson extension: honeydew-type melons 80-100 days'
  WHERE "name" = 'Golden Melon' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 365, "daysToHarvestMax" = 540, "source" = 'ATI Cordillera, SALT-4 brochure: harvest one year after planting; DA-BAR: Queen (Formosa) pineapple 16-18 months'
  WHERE "name" = 'Pineapple' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 90, "daysToHarvestMax" = 120, "source" = 'ATI Cordillera, Strawberry Production (2022): plant runners late August to September, harvest season from December; a highland crop'
  WHERE "name" = 'Strawberry' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 360, "daysToHarvestMax" = 400, "source" = 'DA-BPI Lakatan Production Guide: flowers 9-10 months after planting, harvest 3 months after flowering'
  WHERE "name" = 'Lakatan' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 330, "daysToHarvestMax" = 450, "source" = 'DA RFO 12, Banana Production Manual: bunch matures 75-85 days after shooting; MMSU Ilocos trial: most Lakatan and Latundan harvested about 15 months after planting'
  WHERE "name" = 'Latundan' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 365, "daysToHarvestMax" = 480, "source" = 'DOST-PCAARRD: dwarf Saba harvestable at 12-16 months; DA guide: bunch ready 4-5 months after shooting'
  WHERE "name" = 'Saba' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 240, "daysToHarvestMax" = 365, "source" = 'Approximate, no Philippine guide found. DA GCTC tissue-culture lines reported harvestable after about 7 months (BusinessMirror); Lakatan''s 12 months as the upper end'
  WHERE "name" = 'Cavendish' AND "daysToHarvestMin" IS NULL;
UPDATE "CropType" SET "daysToHarvestMin" = 36, "daysToHarvestMax" = 54, "source" = 'DA Caraga, Oyster Mushroom technoguide: fruiting bags incubate 30-45 days, fruit 3-5 days after opening and are picked 3-4 days later (from spawning the bags)'
  WHERE "name" = 'Mushroom' AND "daysToHarvestMin" IS NULL;
