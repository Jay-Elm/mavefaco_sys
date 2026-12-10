import { describe, expect, it } from "vitest";
import { computeForecasts, refreshForecasts, type ForecastPoint } from "./forecastJob";
import { prisma } from "@/lib/prisma";
import { createCropType } from "@/test-utils/integration/helpers";

const NOW = new Date("2026-12-09T03:00:00Z"); // December 2026 in the Philippines

/** Monthly prices with a yearly pattern, `months` of them ending at (endYear, endMonth). */
async function prices(cropTypeId: number, area: string, months: number, endYear = 2026, endMonth = 9) {
  const data = Array.from({ length: months }, (_, i) => {
    const t = endYear * 12 + endMonth - 1 - (months - 1 - i);
    const month = (t % 12) + 1;
    return { cropTypeId, area, year: Math.floor(t / 12), month, pricePerKg: 40 + 0.1 * i + 8 * Math.sin((2 * Math.PI * month) / 12) };
  });
  await prisma.marketPrice.createMany({ data });
}

async function quarters(cropTypeId: number, area: string, count: number, endYear = 2026, endQuarter = 2) {
  const data = Array.from({ length: count }, (_, i) => {
    const t = endYear * 4 + endQuarter - 1 - (count - 1 - i);
    const quarter = (t % 4) + 1;
    return { cropTypeId, area, year: Math.floor(t / 4), quarter, tonnes: 500 + 5 * i + (quarter === 1 ? 200 : 0) };
  });
  await prisma.marketProduction.createMany({ data });
}

describe("computeForecasts", () => {
  it("forecasts the price from Albay through 12 months past the current month", async () => {
    const crop = await createCropType();
    await prices(crop.id, "albay", 60);
    await prices(crop.id, "bicol", 60);

    expect(await computeForecasts(NOW)).toEqual({ price: 1, production: 0, demand: 0 });
    const f = await prisma.cropForecast.findUniqueOrThrow({ where: { cropTypeId_series: { cropTypeId: crop.id, series: "price" } } });
    expect(f).toMatchObject({ area: "albay", lastYear: 2026, lastPeriod: 9, observations: 60 });
    expect(["holt-winters", "seasonal-naive"]).toContain(f.method);
    expect(f.mape).toBe(Math.min(f.mapeHoltWinters, f.mapeNaive));
    const points = f.points as unknown as ForecastPoint[];
    expect(points[0]).toMatchObject({ year: 2026, period: 10 });
    expect(points.at(-1)).toMatchObject({ year: 2027, period: 12 }); // December 2026 + 12 months
    expect(points).toHaveLength(15);
    for (const p of points) expect(p.lower).toBeLessThanOrEqual(p.value);
  });

  it("falls back to Bicol, then the Philippines, when Albay's figures are too few or too old", async () => {
    const short = await createCropType();
    await prices(short.id, "albay", 20); // under 3 years
    await prices(short.id, "bicol", 48);
    const stale = await createCropType();
    await prices(stale.id, "albay", 60, 2025, 6); // stopped 15 months before the newest
    await prices(stale.id, "philippines", 60);
    const none = await createCropType();
    await prices(none.id, "albay", 30);

    expect(await computeForecasts(NOW)).toEqual({ price: 2, production: 0, demand: 0 });
    const area = async (cropTypeId: number) =>
      (await prisma.cropForecast.findUnique({ where: { cropTypeId_series: { cropTypeId, series: "price" } } }))?.area ?? null;
    expect(await area(short.id)).toBe("bicol");
    expect(await area(stale.id)).toBe("philippines");
    expect(await area(none.id)).toBeNull();
  });

  it("uses Albay's figures across a one-month gap", async () => {
    const crop = await createCropType();
    await prices(crop.id, "albay", 48);
    await prisma.marketPrice.deleteMany({ where: { cropTypeId: crop.id, year: 2025, month: 12 } });
    await computeForecasts(NOW);
    expect(await prisma.cropForecast.findFirstOrThrow({ where: { cropTypeId: crop.id } })).toMatchObject({ area: "albay", observations: 48 });
  });

  it("forecasts production by quarter, through 4 quarters past the current one", async () => {
    const crop = await createCropType();
    await quarters(crop.id, "albay", 20);
    expect(await computeForecasts(NOW)).toEqual({ price: 0, production: 1, demand: 0 });
    const f = await prisma.cropForecast.findFirstOrThrow({ where: { cropTypeId: crop.id, series: "production" } });
    const points = f.points as unknown as ForecastPoint[];
    expect(points[0]).toMatchObject({ year: 2026, period: 3 });
    expect(points.at(-1)).toMatchObject({ year: 2027, period: 4 });
  });

  it("forecasts estimated monthly demand in the production forecast's area, spread by the national harvest", async () => {
    const crop = await createCropType();
    await quarters(crop.id, "albay", 20);
    await quarters(crop.id, "philippines", 40);
    await prisma.marketConsumption.createMany({ data: [2016, 2017, 2018, 2019, 2020, 2021, 2022].map((year) => ({ cropTypeId: crop.id, year, perCapitaKg: 3 })) });
    const noNational = await createCropType();
    await quarters(noNational.id, "albay", 20);
    await prisma.marketConsumption.create({ data: { cropTypeId: noNational.id, year: 2022, perCapitaKg: 3 } });

    expect(await computeForecasts(NOW)).toEqual({ price: 0, production: 2, demand: 1 });
    const f = await prisma.cropForecast.findUniqueOrThrow({ where: { cropTypeId_series: { cropTypeId: crop.id, series: "demand" } } });
    // National production runs to 2026 Q2, so the estimate runs to June 2026.
    expect(f).toMatchObject({ area: "albay", lastYear: 2026, lastPeriod: 6 });
    const points = f.points as unknown as ForecastPoint[];
    expect(points[0]).toMatchObject({ year: 2026, period: 7 });
    expect(points.at(-1)).toMatchObject({ year: 2027, period: 12 });
    // Q1 harvests are larger nationally, so February's demand is above August's.
    const at = (y: number, m: number) => points.find((p) => p.year === y && p.period === m)!.value;
    expect(at(2027, 2)).toBeGreaterThan(at(2027, 8));
    for (const p of points) expect(p.lower).toBeGreaterThanOrEqual(0);
  });

  it("replaces old forecasts, dropping crops that no longer qualify", async () => {
    const crop = await createCropType();
    await prices(crop.id, "albay", 48);
    await computeForecasts(NOW);
    await prisma.marketPrice.deleteMany({ where: { cropTypeId: crop.id, year: { lt: 2025 } } });
    expect(await computeForecasts(NOW)).toEqual({ price: 0, production: 0, demand: 0 });
    expect(await prisma.cropForecast.count()).toBe(0);
  });

  it("refreshForecasts adds the counts to a PSA update's result", async () => {
    expect(await refreshForecasts({ prices: 0, errors: [] })).toEqual({ prices: 0, errors: [], forecasts: { price: 0, production: 0, demand: 0 } });
  });
});
