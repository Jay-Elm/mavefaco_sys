/**
 * Forecasting for the crop demand forecast (Plan A, SOP 4). Pure functions,
 * no database: src/lib/forecastJob.ts feeds them the PSA series.
 *
 * Method: Holt-Winters seasonal exponential smoothing (additive seasons,
 * damped additive trend), the standard method for a monthly or quarterly
 * series with a yearly pattern (Hyndman & Athanasopoulos, Forecasting:
 * Principles and Practice, 3rd ed., 2021, ch. 8). Its four weights are
 * chosen by a grid search that minimizes the one-step-ahead squared error on
 * the data.
 *
 * Accuracy: the last full season (12 months, or 4 quarters) is held back,
 * forecast from the figures before it, and compared with what actually
 * happened, as the mean absolute percentage error (MAPE). The same is done
 * for the seasonal naive forecast (same month last year); a series uses
 * whichever was more accurate, and its MAPE is shown to users.
 */

export type Method = "holt-winters" | "seasonal-naive";

export interface HoltWintersParams { alpha: number; beta: number; gamma: number; phi: number }

export interface Forecast {
  method: Method;
  /** The forecast, one value per step ahead. */
  values: number[];
  /** The likely (80%) range around each value. */
  lower: number[];
  upper: number[];
  /** Error on the held-back season, in percent, of the method used and of each method. */
  mape: number;
  mapeHoltWinters: number;
  mapeNaive: number;
  params: HoltWintersParams | null;
}

/** z for a two-sided 80% range. */
const Z80 = 1.2816;

const ALPHAS = [0.05, 0.1, 0.2, 0.3, 0.5, 0.7, 0.9];
const BETAS = [0.01, 0.05, 0.1, 0.2];
const GAMMAS = [0.05, 0.1, 0.2, 0.3, 0.5, 0.7, 0.9];
const PHIS = [0.8, 0.9, 0.98];

/** How many full seasons a series needs before it is forecast (3 years). */
export const MIN_SEASONS = 3;

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * One Holt-Winters pass over y: the sum of squared one-step errors, the
 * final level, trend and seasonal terms, and the errors themselves.
 */
function fit(y: number[], m: number, { alpha, beta, gamma, phi }: HoltWintersParams) {
  let level = mean(y.slice(0, m));
  let trend = (mean(y.slice(m, 2 * m)) - level) / m;
  const season = y.slice(0, m).map((v) => v - level);
  let sse = 0;
  const errors: number[] = [];
  for (let t = m; t < y.length; t++) {
    const s = season[t % m];
    const e = y[t] - (level + phi * trend + s);
    sse += e * e;
    errors.push(e);
    const next = alpha * (y[t] - s) + (1 - alpha) * (level + phi * trend);
    trend = beta * (next - level) + (1 - beta) * phi * trend;
    season[t % m] = gamma * (y[t] - next) + (1 - gamma) * s;
    level = next;
  }
  return { sse, level, trend, season, errors };
}

/**
 * Holt-Winters forecast of h steps for a series with season length m (12
 * for months, 4 for quarters). Needs at least two seasons of data. Values
 * never go below zero; `sd` is the standard deviation of the one-step errors.
 */
export function holtWinters(y: number[], m: number, h: number) {
  if (y.length < 2 * m) throw new Error(`Holt-Winters needs at least ${2 * m} values`);
  let best: { params: HoltWintersParams; run: ReturnType<typeof fit> } | null = null;
  for (const alpha of ALPHAS)
    for (const beta of BETAS)
      for (const gamma of GAMMAS)
        for (const phi of PHIS) {
          const params = { alpha, beta, gamma, phi };
          const run = fit(y, m, params);
          if (!best || run.sse < best.run.sse) best = { params, run };
        }
  const { params, run } = best!;
  const values: number[] = [];
  let damp = 0;
  for (let k = 1; k <= h; k++) {
    damp += Math.pow(params.phi, k);
    values.push(Math.max(0, run.level + damp * run.trend + run.season[(y.length + k - 1) % m]));
  }
  const sd = Math.sqrt(mean(run.errors.map((e) => e * e)));
  return { values, sd, params };
}

/** Same period last season, repeated: the benchmark any method must beat. */
export function seasonalNaive(y: number[], m: number, h: number): number[] {
  return Array.from({ length: h }, (_, k) => y[y.length - m + (k % m)]);
}

/** Mean absolute percentage error, in percent (periods with an actual of 0 are skipped). */
export function mape(actual: number[], predicted: number[]): number {
  const pairs = actual.map((a, i) => [a, predicted[i]]).filter(([a]) => a !== 0);
  if (pairs.length === 0) return Infinity;
  return (100 * pairs.reduce((sum, [a, p]) => sum + Math.abs(a - p) / Math.abs(a), 0)) / pairs.length;
}

/**
 * The series from the end back to its last gap longer than maxGap periods,
 * with shorter gaps filled in a straight line between their neighbours.
 * null marks a missing period. Returns the filled values and the index in
 * `values` where they start.
 */
export function recentRun(values: (number | null)[], maxGap = 2): { start: number; values: number[] } {
  let end = values.length;
  while (end > 0 && values[end - 1] === null) end--;
  let start = end;
  let gap = 0;
  for (let i = end - 1; i >= 0; i--) {
    if (values[i] === null) {
      gap++;
      if (gap > maxGap) break;
    } else {
      gap = 0;
      start = i;
    }
  }
  const run = values.slice(start, end);
  const filled: number[] = [];
  for (let i = 0; i < run.length; i++) {
    const v = run[i];
    if (v !== null) {
      filled.push(v);
      continue;
    }
    let j = i;
    while (run[j] === null) j++;
    const before = filled[filled.length - 1];
    const after = run[j] as number;
    const steps = j - i + 1;
    for (let k = 1; k < steps; k++) filled.push(before + ((after - before) * k) / steps);
    i = j - 1;
  }
  return { start, values: filled };
}

/**
 * Forecasts h steps of a seasonal series (season length m), testing both
 * methods on the last season held back and using the more accurate one.
 * Returns null when there are fewer than MIN_SEASONS seasons of data.
 */
export function forecastSeries(y: number[], m: number, h: number): Forecast | null {
  if (y.length < MIN_SEASONS * m) return null;
  const train = y.slice(0, -m);
  const test = y.slice(-m);
  const mapeHoltWinters = mape(test, holtWinters(train, m, m).values);
  const mapeNaive = mape(test, seasonalNaive(train, m, m));

  if (mapeHoltWinters <= mapeNaive) {
    const { values, sd, params } = holtWinters(y, m, h);
    const width = values.map((_, k) => Z80 * sd * Math.sqrt(k + 1));
    return {
      method: "holt-winters", values, mape: mapeHoltWinters, mapeHoltWinters, mapeNaive, params,
      lower: values.map((v, k) => Math.max(0, v - width[k])),
      upper: values.map((v, k) => v + width[k]),
    };
  }
  const values = seasonalNaive(y, m, h);
  const diffs = y.slice(m).map((v, i) => v - y[i]);
  const sd = Math.sqrt(mean(diffs.map((d) => d * d)));
  const width = values.map((_, k) => Z80 * sd * Math.sqrt(Math.floor(k / m) + 1));
  return {
    method: "seasonal-naive", values, mape: mapeNaive, mapeHoltWinters, mapeNaive, params: null,
    lower: values.map((v, k) => Math.max(0, v - width[k])),
    upper: values.map((v, k) => v + width[k]),
  };
}
