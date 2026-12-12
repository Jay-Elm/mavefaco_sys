import { prisma } from "@/lib/prisma";
import { expectedSupply, toDateString, todayPH, addDays } from "@/lib/planting";
import { DEMAND_WEEKS, PRICE_MONTHS, marketAlerts, marketByCrop, suggestedCrops, type SaleLine } from "@/lib/market";
import { AREAS, PSA_CREDIT, type Area, type SyncArea } from "@/lib/psa";
import { demandSeries, type ConsumptionYear } from "@/lib/demandEstimate";
import { monthGap, monthKey, monthlyDemand, quartersToMonths, type MonthGap } from "@/lib/monthlyDemand";
import { MIN_SEASONAL_YEARS, SEASONAL_YEARS, plantNow, type MonthPoint } from "@/lib/plantNow";
import { demandRanking } from "@/lib/demandRanking";
import { POPULATION_SOURCE } from "@/lib/population";

/**
 * Everything the Market pages show, computed from the database. Totals
 * only: no farm or customer is named, so farmers can see it too.
 */
export async function loadMarket(now: Date = new Date()) {
  const today = todayPH(now);

  const [crops, items, plantings] = await Promise.all([
    prisma.cropType.findMany({
      orderBy: { name: "asc" },
      // aliases: the Market search finds crops by their Filipino and Bikol names too.
      select: { id: true, name: true, daysToHarvestMin: true, daysToHarvestMax: true, source: true, category: true, aliases: true, plantingMonths: true, psaConsumption: true },
    }),
    prisma.orderItem.findMany({
      where: {
        product: { cropTypeId: { not: null } },
        order: { status: { not: "cancelled" }, createdAt: { gte: new Date(`${addDays(today, -31 * (PRICE_MONTHS + 1))}T00:00:00+08:00`) } },
      },
      select: {
        quantity: true,
        price: true,
        product: { select: { cropTypeId: true, unit: true } },
        order: { select: { createdAt: true } },
      },
    }),
    prisma.planting.findMany({
      where: { status: "growing", farmer: { deletedAt: null } },
      select: {
        id: true,
        harvestStart: true,
        harvestEnd: true,
        expectedYield: true,
        cropType: { select: { id: true, name: true } },
        farmer: { select: { id: true, name: true } },
      },
    }),
  ]);

  const sales: SaleLine[] = items.map((i) => ({
    cropTypeId: i.product.cropTypeId!,
    orderedOn: todayPH(i.order.createdAt),
    quantity: i.quantity,
    unit: i.product.unit,
    price: Number(i.price),
  }));

  const upcoming = plantings
    .map((p) => ({ ...p, harvestStart: toDateString(p.harvestStart), harvestEnd: toDateString(p.harvestEnd) }))
    .filter((p) => p.harvestEnd >= today);
  const outlook = expectedSupply(upcoming, today, DEMAND_WEEKS);
  const supply = outlook.crops.map((c) => ({
    cropTypeId: c.cropType.id,
    kg: c.totalKg,
    farms: new Set(c.plantings.map((p) => p.farmer.id)).size,
  }));

  const rows = marketByCrop(crops, sales, supply, today);
  const [psa, forecasts] = await Promise.all([loadPsa(today), loadForecasts(today)]);

  // What to plant now: each crop's plant-today window against members'
  // plantings already due in it.
  const plantNowList = plantNow(
    rows.map((r) => {
      const f = forecasts.get(r.crop.id) ?? null;
      const w = r.plantTodayHarvest;
      return {
        crop: r.crop,
        price: f?.price ? { area: f.price.area, mape: f.price.mape, points: f.price.points } : null,
        seasonal: f?.seasonal ?? null,
        gaps: f?.gaps ?? null,
        signal: r.signal,
        plantedForWindow: w
          ? plantings.filter((p) => p.cropType.id === r.crop.id && toDateString(p.harvestStart) <= w.to && toDateString(p.harvestEnd) >= w.from).length
          : 0,
      };
    }),
    today,
  );
  // Live listings per crop: crops with any are shown by default.
  const listings = new Map(
    (await prisma.product.groupBy({ by: ["cropTypeId"], where: { archivedAt: null, cropTypeId: { not: null } }, _count: { _all: true } }))
      .map((g) => [g.cropTypeId!, g._count._all]),
  );
  return {
    today,
    demandWeeks: DEMAND_WEEKS,
    rows: rows.map((r) => ({
      ...r,
      listings: listings.get(r.crop.id) ?? 0,
      psa: psa.byCrop.get(r.crop.id) ?? emptyPsa(),
      forecast: forecasts.get(r.crop.id) ?? null,
    })),
    plantNow: plantNowList,
    // Every crop's demand forecast for the next 12 months, in Albay, for ranking.
    demandRanking: demandRanking(
      rows.flatMap((r) => {
        const d = forecasts.get(r.crop.id)?.demandMonthly;
        return d ? [{ cropTypeId: r.crop.id, name: r.crop.name, area: d.area, points: d.points }] : [];
      }),
      today,
    ),
    forecastSource: { prices: PSA_CREDIT, population: POPULATION_SOURCE },
    psa: psa.summary,
    alerts: marketAlerts(rows),
    suggestions: suggestedCrops(rows).map((r) => r.crop.id),
    // Listings not yet tied to a crop don't count toward any crop's demand.
    unlinkedListings: await prisma.product.count({ where: { cropTypeId: null, notACrop: false, archivedAt: null } }),
  };
}

type PsaPoint = { month: string; pricePerKg: number };
type PsaQuarter = { year: number; quarter: number; tonnes: number };
export interface CropPsa {
  prices: Record<Area, PsaPoint[]>;
  latest: Record<Area, PsaPoint | null>;
  production: Record<Area, PsaQuarter[]>;
}
const emptyPsa = (): CropPsa => ({
  prices: { albay: [], bicol: [] },
  latest: { albay: null, bicol: null },
  production: { albay: [], bicol: [] },
});
const ym = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

/**
 * PSA farmgate prices (last PRICE_MONTHS months, plus each area's latest
 * figure however old) and the last four quarters of production, per crop.
 */
async function loadPsa(today: string) {
  const [y, m] = today.split("-").map(Number);
  const from = new Date(Date.UTC(y, m - PRICE_MONTHS, 1));
  const fromKey = from.getUTCFullYear() * 100 + from.getUTCMonth() + 1;

  // Only the local areas, and only the years shown (the tables hold every
  // year since 2016 and national figures too, for the forecast); each
  // crop's latest local price, however old, comes from a query of its own.
  const [recent, latestRows, production, fetched] = await Promise.all([
    prisma.marketPrice.findMany({
      where: { area: { in: [...AREAS] }, year: { gte: from.getUTCFullYear() } },
      orderBy: [{ year: "asc" }, { month: "asc" }],
    }),
    prisma.$queryRaw<{ cropTypeId: number; area: string; year: number; month: number; pricePerKg: number }[]>`
      SELECT DISTINCT ON ("cropTypeId", "area") "cropTypeId", "area", "year", "month", "pricePerKg"
      FROM "MarketPrice" WHERE "area" IN ('albay', 'bicol')
      ORDER BY "cropTypeId", "area", "year" DESC, "month" DESC`,
    prisma.marketProduction.findMany({
      where: { area: { in: [...AREAS] }, year: { gte: y - 2 } },
      orderBy: [{ year: "asc" }, { quarter: "asc" }],
    }),
    prisma.marketPrice.aggregate({ _max: { fetchedAt: true } }),
  ]);
  // Older latest prices first, then the recent months in order, so the
  // loop below ends on each crop's newest price as before.
  const recentKeys = new Set(recent.map((p) => `${p.cropTypeId}:${p.area}:${p.year}:${p.month}`));
  const prices = [...latestRows.filter((p) => !recentKeys.has(`${p.cropTypeId}:${p.area}:${p.year}:${p.month}`)), ...recent];

  const byCrop = new Map<number, CropPsa>();
  const get = (id: number) => byCrop.get(id) ?? (byCrop.set(id, emptyPsa()), byCrop.get(id)!);
  let latestMonth: string | null = null;

  for (const p of prices) {
    const area = p.area as Area;
    if (!AREAS.includes(area)) continue;
    const point = { month: ym(p.year, p.month), pricePerKg: Math.round(p.pricePerKg * 100) / 100 };
    const c = get(p.cropTypeId);
    c.latest[area] = point; // ascending, so the last one wins
    if (p.year * 100 + p.month >= fromKey) c.prices[area].push(point);
    if (!latestMonth || point.month > latestMonth) latestMonth = point.month;
  }
  for (const q of production) {
    const area = q.area as Area;
    if (!AREAS.includes(area)) continue;
    const list = get(q.cropTypeId).production[area];
    list.push({ year: q.year, quarter: q.quarter, tonnes: Math.round(q.tonnes * 10) / 10 });
    if (list.length > 4) list.shift();
  }

  return {
    byCrop,
    summary: { source: PSA_CREDIT, latestMonth, updatedAt: fetched._max.fetchedAt?.toISOString() ?? null },
  };
}

export interface CropForecastView {
  /** Monthly farmgate price, 12 months past the current month. */
  price: {
    area: SyncArea; method: string; mape: number; mapeHoltWinters: number; mapeNaive: number;
    lastMonth: string; observations: number; points: MonthPoint[];
  } | null;
  /** Quarterly production in tonnes, 4 quarters past the current quarter. */
  production: {
    area: SyncArea; method: string; mape: number; mapeHoltWinters: number; mapeNaive: number;
    last: { year: number; quarter: number }; observations: number;
    points: { year: number; quarter: number; value: number; lower: number; upper: number }[];
  } | null;
  /**
   * The price's seasonal pattern in the forecast's area over the last
   * SEASONAL_YEARS years: per month (January first), the average price as a
   * percentage of its year's average; null for a month in fewer than
   * MIN_SEASONAL_YEARS of them.
   */
  seasonal: (number | null)[] | null;
  /** Estimated yearly demand (tonnes) in the production forecast's area (Albay without one). */
  demand: { area: SyncArea; years: ReturnType<typeof demandSeries> } | null;
  /**
   * Estimated monthly demand in tonnes (monthlyDemand.ts), forecast 12
   * months past the current month, in the same area.
   */
  demandMonthly: {
    area: SyncArea; method: string; mape: number; mapeHoltWinters: number; mapeNaive: number;
    lastMonth: string; observations: number; points: MonthPoint[];
  } | null;
  /** Expected monthly production in that area: the production forecast's quarters spread over their months. */
  supplyMonthly: { month: string; value: number }[] | null;
  /** Each forecast month's demand against expected production, when both are known. */
  gaps: MonthGap[] | null;
}

/** Years of estimated demand shown before the current one. */
const DEMAND_YEARS_BACK = 5;

/**
 * Stored forecasts (CropForecast, recomputed after each PSA update) and the
 * demand estimate per crop.
 */
async function loadForecasts(today: string): Promise<Map<number, CropForecastView>> {
  const [y] = today.split("-").map(Number);
  const [stored, consumption, seasonalRows] = await Promise.all([
    prisma.cropForecast.findMany(),
    prisma.marketConsumption.findMany({ select: { cropTypeId: true, year: true, perCapitaKg: true }, orderBy: { year: "asc" } }),
    // Each month's price over its year's average, per crop and area, averaged
    // over the last SEASONAL_YEARS years; a year counts only with 6+ months.
    prisma.$queryRaw<{ cropTypeId: number; area: string; month: number; index: number; years: number }[]>`
      SELECT "cropTypeId", "area", "month", AVG("ratio") * 100 AS "index", COUNT(*)::int AS "years"
      FROM (
        SELECT "cropTypeId", "area", "month", "pricePerKg" / AVG("pricePerKg") OVER w AS "ratio", COUNT(*) OVER w AS "n"
        FROM "MarketPrice"
        WHERE "year" > ${y - SEASONAL_YEARS} AND "year" <= ${y} AND "pricePerKg" > 0
        WINDOW w AS (PARTITION BY "cropTypeId", "area", "year")
      ) t
      WHERE "n" >= 6
      GROUP BY "cropTypeId", "area", "month"`,
  ]);
  const seasonal = new Map<string, (number | null)[]>();
  for (const r of seasonalRows) {
    if (r.years < MIN_SEASONAL_YEARS) continue;
    const key = `${r.cropTypeId}:${r.area}`;
    const list = seasonal.get(key) ?? seasonal.set(key, Array(12).fill(null)).get(key)!;
    list[r.month - 1] = Math.round(Number(r.index) * 10) / 10;
  }
  const cons = new Map<number, ConsumptionYear[]>();
  for (const c of consumption) (cons.get(c.cropTypeId) ?? cons.set(c.cropTypeId, []).get(c.cropTypeId)!).push(c);

  const out = new Map<number, CropForecastView>();
  const get = (id: number) => out.get(id) ?? out.set(id, { price: null, seasonal: null, production: null, demand: null, demandMonthly: null, supplyMonthly: null, gaps: null }).get(id)!;
  for (const f of stored) {
    const base = { area: f.area as SyncArea, method: f.method, mape: f.mape, mapeHoltWinters: f.mapeHoltWinters, mapeNaive: f.mapeNaive, observations: f.observations };
    const points = f.points as unknown as MonthPoint[];
    if (f.series === "price") {
      const v = get(f.cropTypeId);
      v.price = { ...base, lastMonth: ym(f.lastYear, f.lastPeriod), points };
      v.seasonal = seasonal.get(`${f.cropTypeId}:${f.area}`) ?? null;
    }
    else if (f.series === "demand")
      get(f.cropTypeId).demandMonthly = { ...base, lastMonth: ym(f.lastYear, f.lastPeriod), points };
    else if (f.series === "production")
      get(f.cropTypeId).production = {
        ...base,
        last: { year: f.lastYear, quarter: f.lastPeriod },
        points: points.map((p) => ({ year: p.year, quarter: p.period, value: p.value, lower: p.lower, upper: p.upper })),
      };
  }
  for (const [id, list] of cons) {
    const v = get(id);
    const area = v.production?.area ?? "albay";
    const years = demandSeries(list, area, y - DEMAND_YEARS_BACK, y + 1);
    if (years.length > 0) v.demand = { area, years };
  }
  for (const v of out.values()) {
    if (v.production) {
      const months = quartersToMonths(new Map(v.production.points.map((p) => [p.year * 4 + p.quarter - 1, p.value])));
      v.supplyMonthly = [...months].sort((a, b) => a[0] - b[0]).map(([i, t]) => ({ month: monthKey(i), value: Math.round(t * 10) / 10 }));
    }
    const dm = v.demandMonthly;
    if (dm && v.supplyMonthly && v.production?.area === dm.area) {
      const supply = new Map(v.supplyMonthly.map((p) => [p.month, p.value]));
      v.gaps = dm.points
        .map((p) => {
          const month = ym(p.year, p.period);
          return supply.has(month) ? monthGap(month, dm.area, p.value, supply.get(month)!) : null;
        })
        .filter((g): g is MonthGap => g !== null);
    }
  }
  return out;
}

/** One crop's price references, for the Add/Edit Product form. */
export async function loadPriceReference(cropTypeId: number, now: Date = new Date()) {
  const crop = await prisma.cropType.findUnique({ where: { id: cropTypeId }, select: { id: true, name: true } });
  if (!crop) return null;
  const { byCrop, summary } = await loadPsa(todayPH(now));
  const psa = byCrop.get(cropTypeId) ?? emptyPsa();
  return { crop, albay: psa.latest.albay, bicol: psa.latest.bicol, source: summary.source };
}

/** Months and quarters of actual figures the forecast graph shows before the forecast. */
export const HISTORY_MONTHS = 60;
const HISTORY_QUARTERS = 24;

/**
 * One crop's actual PSA figures for its forecast graph: the last
 * HISTORY_MONTHS monthly farmgate prices and HISTORY_QUARTERS quarters of
 * production, each in the area its forecast uses (Albay if it has none).
 * Null when the crop doesn't exist.
 */
export async function loadForecastHistory(cropTypeId: number) {
  const crop = await prisma.cropType.findUnique({ where: { id: cropTypeId }, select: { id: true, name: true } });
  if (!crop) return null;
  const stored = await prisma.cropForecast.findMany({ where: { cropTypeId }, select: { series: true, area: true, lastYear: true, lastPeriod: true } });
  const priceF = stored.find((f) => f.series === "price");
  const prodF = stored.find((f) => f.series === "production");
  const demandF = stored.find((f) => f.series === "demand");
  const priceArea = (priceF?.area ?? "albay") as SyncArea;
  const prodArea = (prodF?.area ?? "albay") as SyncArea;
  const demandArea = (demandF?.area ?? prodArea) as SyncArea;

  const [prices, production, consumption, quarters] = await Promise.all([
    prisma.marketPrice.findMany({
      where: { cropTypeId, area: priceArea },
      orderBy: [{ year: "desc" }, { month: "desc" }],
      take: HISTORY_MONTHS,
      select: { year: true, month: true, pricePerKg: true },
    }),
    prisma.marketProduction.findMany({
      where: { cropTypeId, area: prodArea },
      orderBy: [{ year: "desc" }, { quarter: "desc" }],
      take: HISTORY_QUARTERS,
      select: { year: true, quarter: true, tonnes: true },
    }),
    prisma.marketConsumption.findMany({ where: { cropTypeId }, select: { year: true, perCapitaKg: true }, orderBy: { year: "asc" } }),
    // Every quarter, nationally (the demand's monthly pattern) and in the demand's area (its supply).
    prisma.marketProduction.findMany({
      where: { cropTypeId, area: { in: [...new Set(["philippines", demandArea])] } },
      select: { area: true, year: true, quarter: true, tonnes: true },
    }),
  ]);
  const quarterMap = (area: string) => new Map(quarters.filter((q) => q.area === area).map((q) => [q.year * 4 + q.quarter - 1, q.tonnes]));
  const demandMonths = monthlyDemand(consumption, demandArea, quarterMap("philippines"), 2016);
  const supplyMonths = [...quartersToMonths(quarterMap(demandArea))].sort((a, b) => a[0] - b[0]);
  const lastMonths = <T,>(list: T[], index: (t: T) => number) => {
    const newestM = list.length ? index(list.at(-1)!) : 0;
    return list.filter((t) => index(t) > newestM - HISTORY_MONTHS);
  };
  // Only months within HISTORY_MONTHS of the newest one (gaps don't stretch it back).
  const newest = prices[0] ? prices[0].year * 12 + prices[0].month - 1 : 0;
  const newestQ = production[0] ? production[0].year * 4 + production[0].quarter - 1 : 0;
  return {
    crop,
    price: {
      area: priceArea,
      points: prices
        .filter((p) => p.year * 12 + p.month - 1 > newest - HISTORY_MONTHS)
        .reverse()
        .map((p) => ({ month: ym(p.year, p.month), value: Math.round(p.pricePerKg * 100) / 100 })),
    },
    production: {
      area: prodArea,
      points: production
        .filter((q) => q.year * 4 + q.quarter - 1 > newestQ - HISTORY_QUARTERS)
        .reverse()
        .map((q) => ({ year: q.year, quarter: q.quarter, tonnes: Math.round(q.tonnes * 10) / 10 })),
    },
    /** Estimated monthly demand (monthlyDemand.ts); `estimate`: the year's consumption is projected or its pattern borrowed. */
    demand: {
      area: demandArea,
      points: lastMonths(demandMonths, (m) => m.index).map((m) => ({ month: monthKey(m.index), value: m.tonnes, estimate: m.projected })),
    },
    /** The demand area's production, spread over months. */
    supply: {
      area: demandArea,
      points: lastMonths(supplyMonths, ([i]) => i).map(([i, t]) => ({ month: monthKey(i), value: Math.round(t * 10) / 10 })),
    },
  };
}
