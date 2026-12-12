import { populationIn } from "@/lib/population";
import type { SyncArea } from "@/lib/psa";
import type { MonthPoint } from "@/lib/plantNow";

/**
 * Demand Prediction (Market page): every crop's forecast monthly demand for
 * the next 12 months, side by side, so they can be ranked.
 *
 * Each crop's demand forecast is in its own area (Albay, else Bicol, else
 * the Philippines: forecastJob.ts). The estimate is PSA's national
 * consumption per person times the area's population, spread by the
 * national harvest pattern (monthlyDemand.ts), so the same crop's demand in
 * Albay is the area's figure times Albay's population over the area's. Every
 * crop is put on Albay's population that way before they are compared.
 */

export const RANKING_MONTHS = 12;

export interface DemandRankingInput {
  cropTypeId: number;
  name: string;
  area: SyncArea;
  points: MonthPoint[];
}

export interface DemandRanking {
  /** The months covered, "2026-12" first: the current month on, up to 12 that have figures. */
  months: string[];
  /** Crops with a forecast, highest 12-month total first. */
  crops: {
    cropTypeId: number;
    name: string;
    /** Tonnes in Albay per month (in `months` order); null where the forecast has no figure. */
    values: (number | null)[];
    total: number;
  }[];
}

const key = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

/** The 12 month keys from today's month on. */
export function nextMonths(today: string, n = RANKING_MONTHS): string[] {
  const [y, m] = today.split("-").map(Number);
  return Array.from({ length: n }, (_, k) => {
    const i = y * 12 + (m - 1) + k;
    return key(Math.floor(i / 12), (i % 12) + 1);
  });
}

/** A figure for `area` restated for Albay's population in `year`. */
export function toAlbay(value: number, area: SyncArea, year: number): number {
  return area === "albay" ? value : (value * populationIn("albay", year)) / populationIn(area, year);
}

export function demandRanking(forecasts: DemandRankingInput[], today: string): DemandRanking {
  const window = nextMonths(today);
  const byCrop = forecasts.map((f) => {
    const at = new Map(f.points.map((p) => [key(p.year, p.period), toAlbay(p.value, f.area, p.year)]));
    return { f, values: window.map((m) => at.get(m) ?? null) };
  });
  // A month no crop has a figure for (forecasts older than the window) is left out.
  const keep = window.map((_, k) => byCrop.some((c) => c.values[k] !== null));
  const months = window.filter((_, k) => keep[k]);
  const crops = byCrop
    .map(({ f, values }) => {
      const kept = values.filter((_, k) => keep[k]).map((v) => (v === null ? null : Math.round(v * 10) / 10));
      const total = Math.round(kept.reduce<number>((s, v) => s + (v ?? 0), 0) * 10) / 10;
      return { cropTypeId: f.cropTypeId, name: f.name, values: kept, total };
    })
    .filter((c) => c.total > 0)
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  return { months, crops };
}

/** A bar over this many times the next one is cut, so the rest stay readable. */
export const CUT_RATIO = 3;

/**
 * The value a full-width bar stands for: the largest, or, when the largest is
 * over CUT_RATIO times the next (rice against everything else), 1.25 times
 * the next, and the bars above it are drawn cut.
 */
export function barScale(values: number[]): number {
  const [first, second] = values.filter((v) => v > 0).sort((a, b) => b - a);
  if (!first) return 1;
  return second && first > CUT_RATIO * second ? second * 1.25 : first;
}
