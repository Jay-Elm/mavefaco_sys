import { describe, expect, it } from "vitest";
import { forecastSeries, holtWinters, mape, MIN_SEASONS, recentRun, seasonalNaive } from "./forecast";

/** A trend plus a yearly pattern, no noise. */
const seasonal = (n: number, m = 12) => Array.from({ length: n }, (_, t) => 50 + 0.2 * t + 10 * Math.sin((2 * Math.PI * t) / m));

/**
 * Real figures: PSA OpenSTAT farmgate price of ampalaya in Albay, PHP/kg,
 * January 2016 to September 2026 (table 2M/NFG/0032M4AFN05; December 2024
 * missing). Fetched 2026-12-09.
 */
const AMPALAYA_ALBAY: (number | null)[] = [32.19, 24.24, 24.61, 20.34, 21.61, 20.37, 21.2, 25.84, 25.57, 54.25, 58.81, 56.03, 50.4, 30.01, 29.26, 22.67, 15.5, 17.28, 24.83, 22.52, 25.49, 28.06, 42.09, 48.35, 59.63, 58.43, 40.21, 32.66, 26.59, 38.57, 33.98, 38.88, 39.18, 34.31, 40.12, 41.63, 47.4, 40.61, 42.67, 40.88, 36.39, 35.72, 31.59, 36.71, 31.83, 31.59, 41.91, 59.64, 45.2, 36.7, 25.52, 20.62, 21.95, 20.59, 19.68, 28.12, 26.69, 52.92, 78.87, 69.98, 78.65, 34.21, 28.85, 25.93, 25.23, 31.94, 35.2, 38.68, 45.7, 46.16, 42.75, 64.98, 53.34, 56.91, 53.21, 52.77, 44.99, 48.71, 32.53, 37.93, 45.38, 52.81, 68.98, 63.92, 80.76, 56.65, 44.98, 40.84, 26.39, 30.46, 39.83, 51.28, 61.51, 49.64, 57.18, 58.4, 65.0, 70.0, 60.0, 40.0, 35.0, 60.0, 39.4, 48.61, 44.62, 56.26, 55.0, null, 46.22, 55.28, 52.47, 54.15, 54.76, 49.24, 54.07, 59.04, 53.03, 66.31, 58.93, 120.0, 66.01, 54.38, 44.37, 47.33, 72.87, 78.53, 56.39, 67.11, 56.33];

describe("seasonalNaive", () => {
  it("repeats the last season", () => {
    expect(seasonalNaive([1, 2, 3, 4, 5, 6, 7, 8], 4, 6)).toEqual([5, 6, 7, 8, 5, 6]);
  });
});

describe("mape", () => {
  it("is the mean absolute percentage error", () => {
    expect(mape([100, 50], [110, 40])).toBeCloseTo(15);
  });
  it("skips actual zeros, and is Infinity with nothing to compare", () => {
    expect(mape([0, 100], [5, 90])).toBeCloseTo(10);
    expect(mape([0], [1])).toBe(Infinity);
  });
});

describe("recentRun", () => {
  it("fills gaps of up to two periods in a straight line", () => {
    expect(recentRun([10, null, null, 40, 50]).values).toEqual([10, 20, 30, 40, 50]);
  });
  it("starts after the last longer gap, and ignores missing periods at the end", () => {
    expect(recentRun([1, 2, null, null, null, 7, 8, null])).toEqual({ start: 5, values: [7, 8] });
  });
  it("is empty for an empty series", () => {
    expect(recentRun([null, null]).values).toEqual([]);
  });
});

describe("holtWinters", () => {
  it("follows a clean trend and season closely", () => {
    const y = seasonal(72);
    const truth = seasonal(84).slice(72);
    const { values } = holtWinters(y, 12, 12);
    expect(mape(truth, values)).toBeLessThan(2);
  });
  it("needs two seasons of data", () => {
    expect(() => holtWinters(seasonal(20), 12, 3)).toThrow(/24/);
  });
  it("never forecasts below zero", () => {
    const falling = Array.from({ length: 36 }, (_, t) => Math.max(0, 30 - t + 3 * Math.sin(t)));
    expect(Math.min(...holtWinters(falling, 12, 12).values)).toBeGreaterThanOrEqual(0);
  });
});

describe("forecastSeries", () => {
  it("needs MIN_SEASONS seasons", () => {
    expect(forecastSeries(seasonal(MIN_SEASONS * 12 - 1), 12, 12)).toBeNull();
    expect(forecastSeries(seasonal(MIN_SEASONS * 12), 12, 12)).not.toBeNull();
  });

  it("picks Holt-Winters on a series it fits, with a tight range around each value", () => {
    const f = forecastSeries(seasonal(96), 12, 15)!;
    expect(f.method).toBe("holt-winters");
    expect(f.values).toHaveLength(15);
    expect(f.mape).toBe(f.mapeHoltWinters);
    expect(f.mape).toBeLessThan(2);
    f.values.forEach((v, k) => {
      expect(f.lower[k]).toBeLessThanOrEqual(v);
      expect(f.upper[k]).toBeGreaterThanOrEqual(v);
    });
  });

  it("works on quarters too", () => {
    const f = forecastSeries(seasonal(16, 4), 4, 4)!;
    expect(f.values).toHaveLength(4);
  });

  it("on real PSA prices (ampalaya, Albay) uses whichever method tested better", () => {
    const { values } = recentRun(AMPALAYA_ALBAY);
    expect(values).toHaveLength(AMPALAYA_ALBAY.length); // the one missing month is filled
    const f = forecastSeries(values, 12, 15)!;
    // Same result as the Python check of 2026-12-09: Holt-Winters 23.5%, same month last year 19.0%.
    expect(f.mapeHoltWinters).toBeCloseTo(23.5, 0);
    expect(f.mapeNaive).toBeCloseTo(19.0, 0);
    expect(f.method).toBe("seasonal-naive");
    expect(f.values[2]).toBe(120); // December repeats December 2025's spike
    expect(f.lower.every((v) => v >= 0)).toBe(true);
  });
});
