-- Plan A (SOP 4): crop demand forecast from public PSA data.
-- Each crop's PSA Supply Utilization Accounts series, its yearly national
-- consumption, and the stored 12-month forecasts.
ALTER TABLE "CropType" ADD COLUMN "psaConsumptionTable" TEXT;
ALTER TABLE "CropType" ADD COLUMN "psaConsumption" TEXT;

CREATE TABLE "MarketConsumption" (
    "id" SERIAL NOT NULL,
    "cropTypeId" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "perCapitaKg" DOUBLE PRECISION NOT NULL,
    "netFoodTonnes" DOUBLE PRECISION,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketConsumption_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MarketConsumption_cropTypeId_year_key" ON "MarketConsumption"("cropTypeId", "year");
ALTER TABLE "MarketConsumption" ADD CONSTRAINT "MarketConsumption_cropTypeId_fkey" FOREIGN KEY ("cropTypeId") REFERENCES "CropType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "CropForecast" (
    "id" SERIAL NOT NULL,
    "cropTypeId" INTEGER NOT NULL,
    "series" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "mape" DOUBLE PRECISION NOT NULL,
    "mapeHoltWinters" DOUBLE PRECISION NOT NULL,
    "mapeNaive" DOUBLE PRECISION NOT NULL,
    "params" JSONB,
    "lastYear" INTEGER NOT NULL,
    "lastPeriod" INTEGER NOT NULL,
    "observations" INTEGER NOT NULL,
    "points" JSONB NOT NULL,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CropForecast_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CropForecast_cropTypeId_series_key" ON "CropForecast"("cropTypeId", "series");
ALTER TABLE "CropForecast" ADD CONSTRAINT "CropForecast_cropTypeId_fkey" FOREIGN KEY ("cropTypeId") REFERENCES "CropType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Link the catalogue crops already in the database to their PSA consumption
-- series (same as src/lib/cropCatalogue.json). Crops staff renamed keep
-- none until set. Banana and mango varieties, and palay (PSA counts milled
-- rice), are left out on purpose: one PSA figure covers several crops or a
-- different product.
UPDATE "CropType" AS c
SET "psaConsumptionTable" = v.tbl, "psaConsumption" = v.name
FROM (VALUES
  ('Corn', '2B/AA/SU/0012B5ESUA0.px', 'Corn'),
  ('Cassava', '2B/AA/SU/0022B5ESUA1.px', 'Cassava'),
  ('Gabi', '2B/AA/SU/0022B5ESUA1.px', 'Gabi'),
  ('Potato', '2B/AA/SU/0022B5ESUA1.px', 'Potato'),
  ('Camote', '2B/AA/SU/0022B5ESUA1.px', 'Sweet Potato (Camote)'),
  ('Tugui', '2B/AA/SU/0022B5ESUA1.px', 'Tugue'),
  ('Ube', '2B/AA/SU/0022B5ESUA1.px', 'Ubi'),
  ('Ampalaya', '2B/AA/SU/0032B5ESUA2.px', 'Ampalaya'),
  ('Bell Pepper', '2B/AA/SU/0032B5ESUA2.px', 'Bell Pepper'),
  ('Black Pepper', '2B/AA/SU/0032B5ESUA2.px', 'Black Pepper'),
  ('Cabbage', '2B/AA/SU/0032B5ESUA2.px', 'Cabbage'),
  ('Cucumber', '2B/AA/SU/0032B5ESUA2.px', 'Cucumber'),
  ('Eggplant', '2B/AA/SU/0032B5ESUA2.px', 'Eggplant'),
  ('Garlic', '2B/AA/SU/0032B5ESUA2.px', 'Garlic'),
  ('Ginger', '2B/AA/SU/0032B5ESUA2.px', 'Ginger'),
  ('Habitchuelas', '2B/AA/SU/0032B5ESUA2.px', 'Habitchuelas'),
  ('Okra', '2B/AA/SU/0032B5ESUA2.px', 'Okra'),
  ('Patola', '2B/AA/SU/0032B5ESUA2.px', 'Patola'),
  ('Peanut', '2B/AA/SU/0032B5ESUA2.px', 'Peanut'),
  ('Pechay', '2B/AA/SU/0032B5ESUA2.px', 'Pechay'),
  ('Squash', '2B/AA/SU/0032B5ESUA2.px', 'Squash'),
  ('Tomato', '2B/AA/SU/0032B5ESUA2.px', 'Tomato'),
  ('Carrot', '2B/AA/SU/0032B5ESUA2.px', 'Carrots'),
  ('Sayote', '2B/AA/SU/0032B5ESUA2.px', 'Chayote'),
  ('Munggo', '2B/AA/SU/0032B5ESUA2.px', 'Mongo'),
  ('Labanos', '2B/AA/SU/0032B5ESUA2.px', 'Radish'),
  ('Kasoy', '2B/AA/SU/0042B5ESUA3.px', 'Cashew Nut'),
  ('Pili', '2B/AA/SU/0042B5ESUA3.px', 'Pili Nut'),
  ('Atis', '2B/AA/SU/0052B5ESUA4.px', 'Atis'),
  ('Avocado', '2B/AA/SU/0052B5ESUA4.px', 'Avocado'),
  ('Caimito', '2B/AA/SU/0052B5ESUA4.px', 'Caimito'),
  ('Calamansi', '2B/AA/SU/0052B5ESUA4.px', 'Calamansi'),
  ('Chico', '2B/AA/SU/0052B5ESUA4.px', 'Chico'),
  ('Durian', '2B/AA/SU/0052B5ESUA4.px', 'Durian'),
  ('Guyabano', '2B/AA/SU/0052B5ESUA4.px', 'Guyabano'),
  ('Jackfruit', '2B/AA/SU/0052B5ESUA4.px', 'Jackfruit'),
  ('Lanzones', '2B/AA/SU/0052B5ESUA4.px', 'Lanzones'),
  ('Mandarin', '2B/AA/SU/0052B5ESUA4.px', 'Mandarin'),
  ('Mangosteen', '2B/AA/SU/0052B5ESUA4.px', 'Mangosteen'),
  ('Marang', '2B/AA/SU/0052B5ESUA4.px', 'Marang'),
  ('Orange', '2B/AA/SU/0052B5ESUA4.px', 'Orange'),
  ('Papaya', '2B/AA/SU/0052B5ESUA4.px', 'Papaya'),
  ('Pineapple', '2B/AA/SU/0052B5ESUA4.px', 'Pineapple'),
  ('Pomelo', '2B/AA/SU/0052B5ESUA4.px', 'Pomelo'),
  ('Strawberry', '2B/AA/SU/0052B5ESUA4.px', 'Strawberry'),
  ('Watermelon', '2B/AA/SU/0052B5ESUA4.px', 'Watermelon'),
  ('Canistel', '2B/AA/SU/0052B5ESUA4.px', 'Tiesa'),
  ('Cacao', '2B/AA/SU/0062B5ESUA5.px', 'Cacao'),
  ('Coconut', '2B/AA/SU/0062B5ESUA5.px', 'Coconut'),
  ('Coffee', '2B/AA/SU/0062B5ESUA5.px', 'Coffee'),
  ('Sugarcane', '2B/AA/SU/0062B5ESUA5.px', 'Sugarcane')
) AS v(crop, tbl, name)
WHERE c."name" = v.crop AND c."psaConsumption" IS NULL;
