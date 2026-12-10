import { addDays } from "@/lib/planting";
import type { Signal } from "@/lib/market";
import type { SyncArea } from "@/lib/psa";
import type { MonthGap } from "@/lib/monthlyDemand";

/**
 * "What to plant now" (Plan A for SOP 4, part E): ranks the crops a member
 * could plant today by how the market should look when they are ready to
 * harvest. A crop is ranked only if it has a growing time (to know the
 * harvest month) and a price forecast reaching that month.
 *
 * Score, all parts added (0 is neutral):
 * - the price in the harvest month against the year's average (+0.14 for
 *   14% above): from the crop's seasonal pattern over the last
 *   SEASONAL_YEARS years when that month has figures in at least
 *   MIN_SEASONAL_YEARS of them (one unusual year can't decide it); otherwise
 *   from the forecast against its next 12 months, halved when the forecast's
 *   tested error is over UNCERTAIN_MAPE %;
 * - the area's estimated demand in the harvest month against its expected
 *   production that month (GAP_WEIGHT x share; +0.25 when it grows nothing
 *   of what it eats then);
 * - the cooperative's own sales against members' planned harvest
 *   (±COOP_WEIGHT);
 * - members' plantings already due in the same window (-PLANTED_WEIGHT
 *   each, up to -PLANTED_CAP);
 * - the crop's usual planting months, when staff recorded them
 *   (+IN_SEASON in season, OUT_OF_SEASON otherwise).
 */

export const GAP_WEIGHT = 0.25;
export const COOP_WEIGHT = 0.2;
export const PLANTED_WEIGHT = 0.05;
export const PLANTED_CAP = 0.25;
export const IN_SEASON = 0.1;
export const OUT_OF_SEASON = -0.15;
export const UNCERTAIN_MAPE = 40;
export const SEASONAL_YEARS = 5;
export const MIN_SEASONAL_YEARS = 3;

export const AREA_NAME: Record<SyncArea, string> = { albay: "Albay", bicol: "the Bicol region", philippines: "the Philippines" };

export interface MonthPoint { year: number; period: number; value: number; lower: number; upper: number }

export interface PlantNowInput {
  crop: { id: number; name: string; daysToHarvestMin: number | null; daysToHarvestMax: number | null; plantingMonths?: number[] };
  /** The crop's stored monthly price forecast. */
  price: { area: SyncArea; mape: number; points: MonthPoint[] } | null;
  /**
   * The seasonal pattern in the forecast's area: per month (January first),
   * the average price as a percentage of its year's average, or null with
   * too few years.
   */
  seasonal: (number | null)[] | null;
  /** Each forecast month's estimated demand against expected production (monthlyDemand.ts). */
  gaps: MonthGap[] | null;
  /** The cooperative's own market signal (marketByCrop). */
  signal: Signal;
  /** Members' growing plantings whose harvest falls in this crop's plant-today window. */
  plantedForWindow: number;
}

export interface PlantNowPick {
  cropTypeId: number;
  crop: string;
  harvest: { from: string; to: string; month: string };
  price: { area: SyncArea; value: number; lower: number; upper: number; index: number; mape: number };
  /** The harvest month's usual price against the year's average (%), when known. */
  seasonalIndex: number | null;
  /** The harvest month's estimated demand against expected production. */
  gap: MonthGap | null;
  signal: Signal;
  plantedForWindow: number;
  /** True or false when the crop has planting months recorded; null when not. */
  inSeason: boolean | null;
  score: number;
  /** Plain-language reasons, most important first. */
  reasons: string[];
}

const ym = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;
const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthName = (key: string) => `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;

/** One crop's ranking, or null when it can't be ranked (no growing time, no forecast for its harvest month). */
export function plantNowPick(input: PlantNowInput, today: string): PlantNowPick | null {
  const { crop, price } = input;
  if (crop.daysToHarvestMin === null || crop.daysToHarvestMax === null || !price) return null;

  const from = addDays(today, crop.daysToHarvestMin);
  const to = addDays(today, crop.daysToHarvestMax);
  const mid = addDays(today, Math.round((crop.daysToHarvestMin + crop.daysToHarvestMax) / 2));
  const month = mid.slice(0, 7);
  const at = price.points.find((p) => ym(p.year, p.period) === month);
  if (!at) return null;

  // The crop's usual price over the coming year: the forecast months after this one, up to 12.
  const thisMonth = today.slice(0, 7);
  const year = price.points.filter((p) => ym(p.year, p.period) > thisMonth).slice(0, 12);
  if (year.length === 0) return null;
  const usual = year.reduce((s, p) => s + p.value, 0) / year.length;
  if (!(usual > 0)) return null;
  const index = (at.value / usual) * 100;
  const seasonalIndex = input.seasonal?.[Number(month.slice(5, 7)) - 1] ?? null;

  const reasons: string[] = [];
  let score = 0;

  const where = AREA_NAME[price.area];
  const uncertain = price.mape > UNCERTAIN_MAPE;
  if (seasonalIndex !== null) {
    score += (seasonalIndex - 100) / 100;
    const pct = Math.round(Math.abs(seasonalIndex - 100));
    const name = MONTHS[Number(month.slice(5, 7)) - 1];
    reasons.push(
      pct < 3
        ? `${name} prices in ${where} are usually about the year's average.`
        : `Over the last ${SEASONAL_YEARS} years, ${name} prices in ${where} averaged ${pct}% ${seasonalIndex > 100 ? "above" : "below"} the year's average.`,
    );
  } else {
    score += ((index - 100) / 100) * (uncertain ? 0.5 : 1);
    const pct = Math.round(Math.abs(index - 100));
    reasons.push(
      pct < 3
        ? `The price forecast for ${where} is about usual at harvest.`
        : `The price forecast for ${where} is ${pct}% ${index > 100 ? "above" : "below"} its usual at harvest.`,
    );
    if (uncertain) reasons.push(`This crop's price forecast was off by ${Math.round(price.mape)}% when tested, so it counts for less.`);
  }

  const gap = input.gaps?.find((g) => g.month === month) ?? null;
  if (gap) {
    score += GAP_WEIGHT * gap.share;
    const place = AREA_NAME[gap.area];
    const when = monthName(month);
    reasons.push(
      gap.share >= 0.95
        ? `In ${when}, ${place} is expected to grow almost none of what it eats (estimate).`
        : gap.share > 0.05
        ? `In ${when}, ${place} is expected to grow about ${Math.round(gap.share * 100)}% less than it eats (estimate).`
        : gap.share < -0.05
          ? `In ${when}, ${place} is expected to grow more than it eats (estimate).`
          : `In ${when}, ${place} is expected to grow about what it eats (estimate).`,
    );
  }

  if (input.signal === "demand-above-supply") {
    score += COOP_WEIGHT;
    reasons.push("Cooperative customers are buying more than members plan to harvest.");
  } else if (input.signal === "oversupply") {
    score -= COOP_WEIGHT;
    reasons.push("Members already plan to harvest more than cooperative customers buy.");
  }

  if (input.plantedForWindow > 0) {
    score -= Math.min(PLANTED_CAP, PLANTED_WEIGHT * input.plantedForWindow);
    reasons.push(`${input.plantedForWindow} member planting${input.plantedForWindow === 1 ? " is" : "s are"} already due around then.`);
  }

  const months = crop.plantingMonths ?? [];
  const inSeason = months.length > 0 ? months.includes(Number(today.slice(5, 7))) : null;
  if (inSeason === true) {
    score += IN_SEASON;
    reasons.push("This is one of its usual planting months.");
  } else if (inSeason === false) {
    score += OUT_OF_SEASON;
    reasons.push("Not its usual planting month.");
  }

  return {
    cropTypeId: crop.id,
    crop: crop.name,
    harvest: { from, to, month },
    price: { area: price.area, value: at.value, lower: at.lower, upper: at.upper, index: Math.round(index), mape: round(price.mape, 1) },
    seasonalIndex: seasonalIndex === null ? null : Math.round(seasonalIndex),
    gap,
    signal: input.signal,
    plantedForWindow: input.plantedForWindow,
    inSeason,
    score: round(score, 3),
    reasons: [`Plant now, harvest around ${monthName(month)}.`, ...reasons],
  };
}

/** Every crop that can be ranked, best first (ties by name). */
export function plantNow(inputs: PlantNowInput[], today: string): PlantNowPick[] {
  return inputs
    .map((i) => plantNowPick(i, today))
    .filter((p): p is PlantNowPick => p !== null)
    .sort((a, b) => b.score - a.score || a.crop.localeCompare(b.crop));
}
