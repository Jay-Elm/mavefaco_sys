import { Prisma } from "../../generated/prisma";
import { prisma } from "@/lib/prisma";
import { todayPH } from "@/lib/planting";
import { SYNC_AREAS, type SyncArea } from "@/lib/psa";
import { forecastSeries, MIN_SEASONS, recentRun, type Forecast } from "@/lib/forecast";
import type { ConsumptionYear } from "@/lib/demandEstimate";
import { monthlyDemand } from "@/lib/monthlyDemand";

/**
 * Recomputes every crop's stored forecasts (CropForecast) from the PSA
 * figures in the database: the monthly farmgate price, 12 months past the
 * current month, the quarterly production, 4 quarters past the current
 * quarter, and the estimated monthly demand (monthlyDemand.ts), 12 months
 * past the current month, in the production forecast's area (Albay without
 * one). Run after each PSA update (weekly cron, staff "Update PSA figures
 * now"); pages only read the results.
 *
 * Each series uses the first area, in the order Albay, Bicol, Philippines,
 * whose figures are recent (no more than a few periods behind the newest PSA
 * has for the crop anywhere) and long enough (MIN_SEASONS years without a
 * gap longer than two periods).
 */

export type Series = "price" | "production" | "demand";

/** How far behind the crop's newest PSA figure an area may be and still be used. */
const LAG_ALLOWED: Record<Series, number> = { price: 3, production: 1, demand: 3 };
/** Season length: 12 months, 4 quarters. */
const SEASON: Record<Series, number> = { price: 12, production: 4, demand: 12 };
/** Never forecast further than this many periods past the last figure. */
const MAX_STEPS: Record<Series, number> = { price: 24, production: 8, demand: 24 };

export interface ForecastPoint { year: number; period: number; value: number; lower: number; upper: number }

/** One crop's series by area: period index (year x season + period - 1) to value. */
type ByArea = Map<SyncArea, Map<number, number>>;

export interface SeriesForecast { area: SyncArea; forecast: Forecast; last: number; observations: number }

/**
 * Picks the area and forecasts one crop's series up to period index `until`
 * (inclusive). Null when no area has enough recent figures.
 */
export function forecastCrop(byArea: ByArea, series: Series, until: number): SeriesForecast | null {
  const m = SEASON[series];
  const newest = Math.max(...[...byArea.values()].flatMap((v) => [...v.keys()]));
  if (!Number.isFinite(newest)) return null;
  for (const area of SYNC_AREAS) {
    const points = byArea.get(area);
    if (!points || points.size === 0) continue;
    const keys = [...points.keys()];
    const first = Math.min(...keys);
    const last = Math.max(...keys);
    if (last < newest - LAG_ALLOWED[series]) continue;
    const run = recentRun(Array.from({ length: last - first + 1 }, (_, i) => points.get(first + i) ?? null));
    if (run.values.length < MIN_SEASONS * m) continue;
    const steps = Math.min(MAX_STEPS[series], Math.max(m, until - last));
    const forecast = forecastSeries(run.values, m, steps);
    if (forecast) return { area, forecast, last, observations: run.values.length };
  }
  return null;
}

/** Period index to { year, period } (period: month 1-12 or quarter 1-4). */
const unindex = (i: number, m: number) => ({ year: Math.floor(i / m), period: (i % m) + 1 });
const round2 = (n: number) => Math.round(n * 100) / 100;
const round1 = (n: number) => Math.round(n * 10) / 10;
/** First year of the monthly demand history (PSA consumption starts in 2016). */
const DEMAND_FROM = 2016;

export function toPoints(f: SeriesForecast, series: Series): ForecastPoint[] {
  const m = SEASON[series];
  return f.forecast.values.map((value, k) => ({
    ...unindex(f.last + k + 1, m),
    value: round2(value),
    lower: round2(f.forecast.lower[k]),
    upper: round2(f.forecast.upper[k]),
  }));
}

export async function computeForecasts(now: Date = new Date()) {
  const [y, mo] = todayPH(now).split("-").map(Number);
  const until: Record<Series, number> = {
    price: y * 12 + (mo - 1) + 12,
    production: y * 4 + Math.floor((mo - 1) / 3) + 4,
    demand: y * 12 + (mo - 1) + 12,
  };

  const [prices, production, consumption] = await Promise.all([
    prisma.marketPrice.findMany({ select: { cropTypeId: true, area: true, year: true, month: true, pricePerKg: true } }),
    prisma.marketProduction.findMany({ select: { cropTypeId: true, area: true, year: true, quarter: true, tonnes: true } }),
    prisma.marketConsumption.findMany({ select: { cropTypeId: true, year: true, perCapitaKg: true }, orderBy: { year: "asc" } }),
  ]);

  const byCrop = new Map<string, ByArea>();
  const add = (series: Series, cropTypeId: number, area: string, index: number, value: number) => {
    if (!(SYNC_AREAS as readonly string[]).includes(area)) return;
    const key = `${series}:${cropTypeId}`;
    const areas = byCrop.get(key) ?? byCrop.set(key, new Map()).get(key)!;
    const points = areas.get(area as SyncArea) ?? areas.set(area as SyncArea, new Map()).get(area as SyncArea)!;
    points.set(index, value);
  };
  for (const p of prices) add("price", p.cropTypeId, p.area, p.year * 12 + p.month - 1, p.pricePerKg);
  for (const q of production) add("production", q.cropTypeId, q.area, q.year * 4 + q.quarter - 1, q.tonnes);

  const data: Prisma.CropForecastCreateManyInput[] = [];
  for (const [key, byArea] of byCrop) {
    const [series, id] = key.split(":") as [Series, string];
    const f = forecastCrop(byArea, series, until[series]);
    if (!f) continue;
    const last = unindex(f.last, SEASON[series]);
    data.push({
      cropTypeId: Number(id),
      series,
      area: f.area,
      method: f.forecast.method,
      mape: round2(f.forecast.mape),
      mapeHoltWinters: round2(f.forecast.mapeHoltWinters),
      mapeNaive: round2(f.forecast.mapeNaive),
      params: f.forecast.params ? { ...f.forecast.params } : Prisma.JsonNull,
      lastYear: last.year,
      lastPeriod: last.period,
      observations: f.observations,
      points: toPoints(f, series) as unknown as Prisma.InputJsonValue,
    });
  }

  // Estimated monthly demand, in the production forecast's area.
  const national = new Map<number, Map<number, number>>();
  for (const q of production)
    if (q.area === "philippines") (national.get(q.cropTypeId) ?? national.set(q.cropTypeId, new Map()).get(q.cropTypeId)!).set(q.year * 4 + q.quarter - 1, q.tonnes);
  const cons = new Map<number, ConsumptionYear[]>();
  for (const c of consumption) (cons.get(c.cropTypeId) ?? cons.set(c.cropTypeId, []).get(c.cropTypeId)!).push(c);
  for (const [id, list] of cons) {
    const area = (data.find((d) => d.series === "production" && d.cropTypeId === id)?.area ?? "albay") as SyncArea;
    const months = monthlyDemand(list, area, national.get(id) ?? new Map(), DEMAND_FROM);
    if (months.length === 0) continue;
    const f = forecastCrop(new Map([[area, new Map(months.map((p) => [p.index, p.tonnes]))]]), "demand", until.demand);
    if (!f) continue;
    const last = unindex(f.last, 12);
    data.push({
      cropTypeId: id,
      series: "demand",
      area,
      method: f.forecast.method,
      mape: round2(f.forecast.mape),
      mapeHoltWinters: round2(f.forecast.mapeHoltWinters),
      mapeNaive: round2(f.forecast.mapeNaive),
      params: f.forecast.params ? { ...f.forecast.params } : Prisma.JsonNull,
      lastYear: last.year,
      lastPeriod: last.period,
      observations: f.observations,
      points: toPoints(f, "demand").map((p) => ({ ...p, value: round1(p.value), lower: round1(Math.max(0, p.lower)), upper: round1(p.upper) })) as unknown as Prisma.InputJsonValue,
    });
  }

  // Replaced all at once, so a crop that lost its figures loses its forecast too.
  await prisma.$transaction([prisma.cropForecast.deleteMany(), prisma.cropForecast.createMany({ data })]);
  return {
    price: data.filter((d) => d.series === "price").length,
    production: data.filter((d) => d.series === "production").length,
    demand: data.filter((d) => d.series === "demand").length,
  };
}

/**
 * After a PSA update: recomputes the forecasts and adds the counts to the
 * update's result. A failure here is reported like a PSA table failure, and
 * the figures already saved stay.
 */
export async function refreshForecasts<R extends { errors: string[] }>(result: R) {
  try {
    return { ...result, forecasts: await computeForecasts() };
  } catch (err) {
    return { ...result, forecasts: null, errors: [...result.errors, `Forecasts: ${err instanceof Error ? err.message : String(err)}`] };
  }
}
