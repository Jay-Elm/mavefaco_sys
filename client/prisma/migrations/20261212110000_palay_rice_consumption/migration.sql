-- Palay gets PSA's rice consumption (Supply Utilization Accounts, rice and
-- corn table), so rice joins the demand forecast and Demand Prediction. PSA
-- counts milled rice; the weekly PSA update saves it as palay equivalent
-- (milled rice / 0.654, src/lib/psa.ts). A crop staff already linked keeps
-- its series.
UPDATE "CropType"
SET "psaConsumptionTable" = '2B/AA/SU/0012B5ESUA0.px', "psaConsumption" = 'Rice'
WHERE "name" = 'Palay' AND "psaConsumptionTable" IS NULL;
