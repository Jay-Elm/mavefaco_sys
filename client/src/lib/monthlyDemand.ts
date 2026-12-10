import { demandIn, type ConsumptionYear } from "@/lib/demandEstimate";
import type { SyncArea } from "@/lib/psa";

/**
 * Monthly demand estimate (Plan A for SOP 4, owner's decision 2026-12-10):
 * no public source publishes crop demand by month, so it is estimated.
 *
 * - A year's demand in the area: PSA per-person consumption x population
 *   (demandEstimate.ts).
 * - Spread over its months by the national harvest pattern that year: the
 *   share of the year's Philippine production that falls in each month.
 *   Vegetables are eaten soon after harvest and the country imports few of
 *   them, so what the Philippines harvests in a month is close to what it
 *   eats then. The area's own harvests are NOT used for this: Albay grows
 *   some crops almost only in one season and buys the rest from elsewhere.
 * - PSA counts production by quarter; a quarter is spread over its three
 *   months along a line between it and its neighbouring quarters, keeping
 *   the quarter's total (quartersToMonths).
 *
 * The area's own production, spread the same way, is the monthly supply the
 * demand is compared against.
 */

/** Month index: year x 12 + month - 1. Quarter index: year x 4 + quarter - 1. */
export const monthIndex = (year: number, month: number) => year * 12 + month - 1;
export const monthOf = (i: number) => ({ year: Math.floor(i / 12), month: (i % 12) + 1 });
export const monthKey = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;

/**
 * Quarterly totals spread over months. Each quarter's level (a third of its
 * total) sits on its middle month; the first and last months lean a third of
 * the way toward the neighbouring quarter's level (its own level when that
 * quarter is missing), and the three are scaled back to the quarter's total.
 */
export function quartersToMonths(quarters: Map<number, number>): Map<number, number> {
  const out = new Map<number, number>();
  for (const [q, total] of quarters) {
    const level = total / 3;
    const prev = quarters.has(q - 1) ? quarters.get(q - 1)! / 3 : level;
    const next = quarters.has(q + 1) ? quarters.get(q + 1)! / 3 : level;
    const raw = [level + (prev - level) / 3, level, level + (next - level) / 3].map((v) => Math.max(0, v));
    const sum = raw[0] + raw[1] + raw[2];
    raw.forEach((v, k) => out.set(q * 3 + k, sum > 0 ? (v / sum) * total : total / 3));
  }
  return out;
}

/** Years of national harvest pattern averaged for a year that lacks one. */
export const PROFILE_YEARS = 5;

/**
 * Each month's share of its year's national production: the year's own when
 * all 12 months have figures, else the average of the last PROFILE_YEARS
 * complete years before it (null when there is none).
 */
export function monthlyShares(national: Map<number, number>, year: number): { shares: number[]; own: boolean } | null {
  const own = (y: number) => {
    const v = Array.from({ length: 12 }, (_, k) => national.get(monthIndex(y, k + 1)));
    if (v.some((x) => x === undefined)) return null;
    const total = (v as number[]).reduce((s, x) => s + x, 0);
    return total > 0 ? (v as number[]).map((x) => x / total) : null;
  };
  const mine = own(year);
  if (mine) return { shares: mine, own: true };
  const years = [...new Set([...national.keys()].map((i) => monthOf(i).year))].filter((y) => y < year).sort((a, b) => b - a);
  const complete = years.map(own).filter((s): s is number[] => s !== null).slice(0, PROFILE_YEARS);
  if (complete.length === 0) return null;
  return { shares: Array.from({ length: 12 }, (_, k) => complete.reduce((s, c) => s + c[k], 0) / complete.length), own: false };
}

export interface DemandMonth {
  index: number;
  tonnes: number;
  /** The year's consumption is a projection, or its harvest pattern is borrowed from earlier years. */
  projected: boolean;
}

/**
 * Estimated demand per month in `area`, from January of `fromYear` to the
 * last month national production covers. Empty without consumption figures
 * or national production.
 */
export function monthlyDemand(consumption: ConsumptionYear[], area: SyncArea, nationalQuarters: Map<number, number>, fromYear: number): DemandMonth[] {
  if (nationalQuarters.size === 0) return [];
  const national = quartersToMonths(nationalQuarters);
  const lastMonth = Math.max(...national.keys());
  const out: DemandMonth[] = [];
  for (let year = fromYear; year <= monthOf(lastMonth).year; year++) {
    const d = demandIn(consumption, area, year);
    const s = monthlyShares(national, year);
    if (!d || !s) continue;
    for (let k = 0; k < 12; k++) {
      const index = monthIndex(year, k + 1);
      if (index > lastMonth) break;
      out.push({ index, tonnes: Math.round(d.tonnes * s.shares[k] * 10) / 10, projected: d.projected || !s.own });
    }
  }
  return out;
}

export interface MonthGap {
  month: string;
  area: SyncArea;
  demandTonnes: number;
  supplyTonnes: number;
  /** (demand - supply) / demand, between -1 and 1: positive, the area grows less than it eats that month. */
  share: number;
}

/** A month's estimated demand against the area's expected production (both forecasts). */
export function monthGap(month: string, area: SyncArea, demand: number, supply: number): MonthGap | null {
  if (!(demand > 0) || !Number.isFinite(supply)) return null;
  const share = Math.max(-1, Math.min(1, (demand - supply) / demand));
  return { month, area, demandTonnes: Math.round(demand), supplyTonnes: Math.round(supply), share: Math.round(share * 1000) / 1000 };
}
