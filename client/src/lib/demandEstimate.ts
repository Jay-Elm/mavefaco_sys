import { populationIn } from "@/lib/population";
import type { SyncArea } from "@/lib/psa";

/**
 * Estimated yearly demand for a crop in an area (Plan A for SOP 4, part A).
 *
 * No public source publishes crop demand, so it is estimated the way PSA's
 * own Supply Utilization Accounts measure what the country eats: the yearly
 * net food disposable per person (kg) times the area's population. PSA
 * publishes consumption per person nationally and yearly only (the latest is
 * 2022 for most crops), so the same per-person figure is used for Albay and
 * Bicol, and the years PSA has not published yet are projected.
 */

export interface ConsumptionYear { year: number; perCapitaKg: number }

/** Years of published figures the projection's straight line is drawn through. */
export const TREND_YEARS = 5;
/**
 * A projected figure stays within this share of the latest published one, so
 * a short trend can't run away (or below zero) over several unpublished years.
 */
export const PROJECTION_LIMIT = 0.25;

export interface PerCapita { kg: number; projected: boolean }

/**
 * Kilos per person per year in `year`: PSA's figure when published; for
 * later years, the straight-line trend of the last TREND_YEARS published
 * years, kept within PROJECTION_LIMIT of the latest. Null before the first
 * published year or with no figures at all.
 */
export function perCapitaIn(consumption: ConsumptionYear[], year: number): PerCapita | null {
  const known = consumption.filter((c) => Number.isFinite(c.perCapitaKg) && c.perCapitaKg >= 0).sort((a, b) => a.year - b.year);
  if (known.length === 0) return null;
  const exact = known.find((c) => c.year === year);
  if (exact) return { kg: exact.perCapitaKg, projected: false };
  const latest = known[known.length - 1];
  if (year < latest.year) return null; // a missing year inside the published range: not guessed
  const recent = known.slice(-TREND_YEARS);
  const kg = recent.length < 2 ? latest.perCapitaKg : trendAt(recent, year);
  const lo = latest.perCapitaKg * (1 - PROJECTION_LIMIT);
  const hi = latest.perCapitaKg * (1 + PROJECTION_LIMIT);
  return { kg: Math.min(hi, Math.max(lo, kg)), projected: true };
}

/** Least-squares straight line through (year, kg), read at `year`. */
function trendAt(points: ConsumptionYear[], year: number): number {
  const n = points.length;
  const mx = points.reduce((s, p) => s + p.year, 0) / n;
  const my = points.reduce((s, p) => s + p.perCapitaKg, 0) / n;
  const sxx = points.reduce((s, p) => s + (p.year - mx) ** 2, 0);
  const sxy = points.reduce((s, p) => s + (p.year - mx) * (p.perCapitaKg - my), 0);
  const slope = sxx === 0 ? 0 : sxy / sxx;
  return my + slope * (year - mx);
}

export interface DemandYear { year: number; tonnes: number; perCapitaKg: number; population: number; projected: boolean }

/** Estimated demand in tonnes for one area and year, or null without consumption figures. */
export function demandIn(consumption: ConsumptionYear[], area: SyncArea, year: number): DemandYear | null {
  const pc = perCapitaIn(consumption, year);
  if (!pc) return null;
  const population = populationIn(area, year);
  return {
    year,
    tonnes: Math.round((pc.kg * population) / 1000),
    perCapitaKg: Math.round(pc.kg * 100) / 100,
    population,
    projected: pc.projected,
  };
}

/** Estimated demand for every year from `from` to `to` that can be estimated. */
export function demandSeries(consumption: ConsumptionYear[], area: SyncArea, from: number, to: number): DemandYear[] {
  const out: DemandYear[] = [];
  for (let y = from; y <= to; y++) {
    const d = demandIn(consumption, area, y);
    if (d) out.push(d);
  }
  return out;
}

export interface SupplyGap {
  area: SyncArea;
  /** Estimated demand over the period, tonnes. */
  demandTonnes: number;
  /** Production over the same period (forecast), tonnes. */
  supplyTonnes: number;
  /** (demand - supply) / demand, between -1 and 1: positive, the area grows less than it eats. */
  share: number;
  projected: boolean;
}

/**
 * The area's estimated yearly demand against the production expected over
 * the same 12 months (four forecast quarters). Null when either is missing.
 */
export function supplyGap(consumption: ConsumptionYear[], area: SyncArea, year: number, supplyTonnes: number | null): SupplyGap | null {
  if (supplyTonnes === null || !Number.isFinite(supplyTonnes)) return null;
  const d = demandIn(consumption, area, year);
  if (!d || d.tonnes <= 0) return null;
  const share = Math.max(-1, Math.min(1, (d.tonnes - supplyTonnes) / d.tonnes));
  return { area, demandTonnes: d.tonnes, supplyTonnes: Math.round(supplyTonnes), share: Math.round(share * 1000) / 1000, projected: d.projected };
}
