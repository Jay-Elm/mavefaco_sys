# Plan A: SOP 4, demand forecast from public data and what to plant now

Written 2026-12-09 for the panel correction on SOP 4 ("provide the cooperative suggestions based on consumer demand").
Status: plan only, no code yet. Waiting on the panel or adviser to accept the data approach (step 0).

## What the panel asked for

1. Public, legitimate data (DA, PSA or similar) covering the past 5 years of crop demand, by day or month.
2. The best algorithm we can justify, to forecast demand for this month and the next months.
3. A graph of the next 12 months.
4. Planting suggestions that take the harvest date into account: plant now what the market will want when it is ready to harvest.

## What public data exists (checked on PSA OpenSTAT, 2026-12-09)

| Data | Table(s) | How often | Area | Years | Crops |
|---|---|---|---|---|---|
| Farmgate price (PHP/kg) | 2M/NFG/0032M4AFN01..08 | Monthly | Albay, Bicol (and every province) | 2010 to 2026 | 111 of our 143 crops |
| Production volume (tonnes) | 2E/CS/0012/0072/0082E4EVCP* | Quarterly | Albay, Bicol | many years to 2026 | most crops |
| Consumption: net food disposable, kg per person per year (Supply Utilization Accounts) | 2B/AA/SU/0012..0072B5ESUA* | Yearly | National only | 1990 to 2022 | about 60: 26 vegetables, 7 root crops, rice, corn, 21 fruits, 2 nuts, 4 commercial crops |
| Population | PSA 2020 Census and 2024 POPCEN | Census years | Albay, Bicol | 2020, 2024 | none |

**No public source gives daily or monthly demand**, and none gives demand for Albay or Tabaco. DA publishes prices (Bantay Presyo), not demand. PhilRice republishes the PSA accounts for rice. So Plan A builds an **estimate** from the official series and labels it as one.

## Step 0: panel acceptance (owner)

Ask the panel or adviser whether this approach is acceptable before any code:
"No public monthly demand data exists. We will (1) estimate Albay's yearly demand from PSA's per-person consumption times Albay's population, (2) forecast the monthly PSA farmgate price for Albay, which rises when demand is above supply, and (3) forecast Albay's production, then suggest crops whose harvest month is forecast to be tight."

## How the numbers are made

### A. Estimated demand (tonnes)
- Yearly demand, Albay = PSA per-person net food disposable (kg/yr) x Albay population / 1000.
- Years after 2022 (PSA has not published them yet): per-person consumption carried forward from a straight-line trend over the last 5 published years; population grown at the 2020 to 2024 census rate. Shown as "projected".
- Monthly demand = yearly / 12. PSA publishes consumption only yearly, so we do not invent a monthly pattern; the month-to-month movement comes from prices and production (B, C). This is a stated delimitation.

### B. Price forecast (the monthly market signal)
- Series: Albay farmgate price per crop, monthly, from January 2016 (enough to train and test); the graph shows the last 5 years.
- Albay gaps of 1 to 2 months are filled by straight-line interpolation; a crop with longer gaps falls back to the Bicol series, then the national (Philippines) series; none with 36 months: "not enough data". The graph names the area used. Production follows the same order, and the demand-vs-supply gap uses the population of the same area as the production figures, so both sides always cover the same place. (Decided 2026-12-09.)

### C. Supply forecast (tonnes)
- Albay quarterly production, forecast 4 quarters ahead, split evenly into months.
- Supply gap = estimated demand minus forecast production (positive = Albay grows less than it eats).

### D. Algorithm
- **Holt-Winters seasonal exponential smoothing** (triple exponential smoothing, additive), season length 12 for monthly prices and 4 for quarterly production.
- Its three smoothing weights (level, trend, season) are picked per crop by a grid search that minimizes the one-step forecast error on the training data.
- **Accuracy test (backtest):** hide the last 12 known months, forecast them, measure MAPE (mean absolute percentage error). Compare with the seasonal naive forecast (same month last year). Each crop uses whichever was more accurate, and the page shows it ("Tested on the last 12 months: off by 9% on average").
- Forecast range: plus or minus 1.28 x the residual standard deviation x sqrt(months ahead) (about an 80% range), shaded on the graph.
- Needs at least 36 months of data (3 seasons); fewer: no forecast for that crop.
- Why this and not others: monthly farm prices are seasonal with a slow trend, which is exactly what Holt-Winters models; it is explainable to the panel, runs in TypeScript inside the app (no Python, no paid service), and is a standard benchmark (Hyndman and Athanasopoulos, Forecasting: Principles and Practice, 3rd ed., 2021). SARIMA can be named in the manuscript as a comparison; machine learning models need far more data than 120 monthly points.
- The measured MAPE also gives SOP 5 "accuracy" a measured figure from the system itself.

### E. What to plant now
For each crop with a growing time and a forecast:
- Harvest month = today + midpoint of its days to harvest.
- Score at the harvest month:
  - price in the harvest month vs the year's average (higher = better): the crop's 5-year seasonal pattern (2022-2026, a month needs 3 years of figures), else the forecast vs its next 12 months (halved when the tested error is over 40%). Changed in A3: when "same month last year" wins the test, a single forecast month is just last year's value, and one odd year (corn, March 2026) decided the ranking.
  - supply gap (Albay grows less than estimated demand = better),
  - the cooperative's own orders in the last 8 weeks (existing market signal),
  - minus what the cooperative's farmers already planted for that harvest window (existing planned supply),
  - planting calendar: in season now = boost; out of season = shown, marked "not the usual planting month".
- Top crops shown with plain reasons, for example: "Plant now, harvest around March 2027. Price expected PHP 62/kg, 14% above its usual. Albay grows less than it eats. 3 farmers already planted it."
- Crops without a growing time are left out of "plant now" (staff can add one on Crop Types). Today 19 catalogue crops have DA growing times plus those staff set.

## Rounds (each: tests, build, commit, ask before push)

**Round A1: data** (done, live f8438cd)
- Migration: `MarketConsumption` (cropTypeId, year, perCapitaKg, netFoodTonnes), `CropType.psaConsumption` (the SUA commodity name), area population constants with their PSA source in `src/lib/population.ts`.
- `src/lib/psa.ts`: history back to 2016 for prices and production (first full load in chunks by year to stay under PX-Web cell limits and Vercel's 60 s; weekly cron keeps fetching the last 2 years); new SUA fetch (yearly, national).
- Match SUA names to catalogue crops (e.g. "Carrots" to Carrot, "Mongo" to Mung bean) in `cropCatalogue.json`.

**Round A2: forecasting engine** (done, live f8438cd)
- `src/lib/forecast.ts`: Holt-Winters, grid search, seasonal naive, backtest, MAPE, range. Pure functions, unit tested on known series (flat, straight trend, pure seasonal, a real PSA crop checked by hand in a spreadsheet).
- `DemandForecast` table (cropTypeId, area, series = price | production | demand, year, month, value, lower, upper, method, mape, computedAt), recomputed after each PSA sync and by staff "Update PSA figures now".

**Round A3: demand estimate and plant-now ranking** (done 2026-12-09)
- `src/lib/demandEstimate.ts` (A) and `src/lib/plantNow.ts` (E), unit tested; `/api/market` gains `forecasts` and `plantNow`; farmer and staff routes, admin parity test updated.

**Round A4: screens** (done 2026-12-09)
- Market page (staff and farmer): "Demand forecast" section with crop picker; graph of 5 years actual + 12 months forecast with shaded range (extends `components/market/PriceTrend.tsx`, no new chart library); switch between Price and Demand vs supply; table of the next 12 months; accuracy line; PSA credit and "estimate" label.
- "What to plant now" card on the Market page and the farmer Overview; the planting form shows the forecast for the crop's harvest month.
- Screenshots at phone, tablet and desktop widths.

**Round A5: growing times coverage** (done 2026-12-10: Pako, Papaya, Green Papaya from DA/ATI guides; no other DA/ATI figures found online, fruit trees left out; the rest on a list for DA Tabaco, entered by staff)
- Find DA/ATI growing times for the crops that have a forecast but no growing time (start with the ~60 with consumption data); staff can also enter them.

**Round A5b: monthly demand** (done 2026-12-11, owner asked for a monthly demand forecast rather than price): yearly demand estimate spread over months by the national quarterly harvest pattern, forecast 12 months ahead per crop (CropForecast `demand`), shown as the Market's default Demand forecast graph against the area's production; What to plant now scores the harvest month's gap.

**Round A6: documents**
- Repo docs (SCOPE_AND_DELIMITATIONS, DEVELOPMENT_STATUS, WHERE_WE_LEFT_OFF, README), Scope Claude Doc.
- Manuscript v14: SOP 4 results rewritten; Methods: data sources, demand estimate, Holt-Winters, backtest; Definition of Terms (Net Food Disposable, Holt-Winters, MAPE, Demand estimate); Delimitations (national per-person figures, consumption yearly not monthly, PSA about 2 months behind and SUA stops at 2022, forecasts only for PSA-covered crops); Appendix B new tables; new figures; References (PSA SUA tables, PSA census, Hyndman and Athanasopoulos 2021, Holt 1957/2004, Winters 1960); Appendix I code excerpt; SOP 5 accuracy can cite the MAPE.

## Decisions (recommended option first)

1. Main monthly forecast: **price (monthly, Albay) plus estimated demand vs supply** / demand estimate only.
2. Area: **DECIDED 2026-12-09: Albay, then Bicol, then Philippines** (first with enough months; the graph names the area).
3. History stored: **from 2016, graph shows the last 5 years** / only the last 5 years.
4. Algorithm: **Holt-Winters, checked against seasonal naive per crop** / SARIMA / both.
5. Crops: **every crop with a PSA price series (111); demand-vs-supply only for the ~60 with consumption data** / only the ~60.

## Risks

- The panel may not accept price and per-person consumption as "demand": step 0 settles it.
- Consumption data ends in 2022, so later years are projected.
- PSA is about 2 months behind; the current month is itself a forecast.
- PSA OpenSTAT sits behind Cloudflare and limits the size of one query: load history in chunks.
- Manuscript changes after the defense are large (SOP 4 results, methods, delimitations), so v14 waits until Plan A is built.

---

# Plan B: real local demand records, imported (fallback if the panel rejects Plan A's estimate)

Same forecasting engine, graph and plant-now ranking as Plan A (rounds A2 to A4); only the data source changes.

- **Data:** actual monthly volumes requested from offices that keep them: DA Regional Field Office 5 (AMAS market data), the PSA Albay provincial office, the Tabaco City Agriculture Office and public market / trading post records, through letters or the eFOI portal (foi.gov.ph), plus the cooperative's own past sales or delivery logbooks.
- **System:** staff upload a CSV (crop, year, month, kg) on a new "Demand records" page; each upload keeps its source and date; the forecast runs on these records and falls back to Plan A's PSA estimate for crops without records.
- **Pros:** real demand, local, monthly; nothing to defend about proxies.
- **Cons:** depends on offices answering (eFOI can take 15 working days or more) and on the records existing; "publicly available" only once released; someone must type up logbooks.
- **Owner steps:** send the requests now, in parallel with Plan A, so Plan B is ready if needed.
