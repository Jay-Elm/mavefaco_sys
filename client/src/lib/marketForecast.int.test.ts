import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { loadMarket } from "@/lib/marketQuery";
import { populationIn } from "@/lib/population";
import { createCropType, createPlanting, createUser } from "@/test-utils/integration/helpers";

const NOW = new Date("2026-12-09T03:00:00Z"); // December 9, 2026 in the Philippines

/** Monthly price points Oct 2026 to Dec 2027 at 50, with `harvest` ("YYYY-MM") at `at`. */
function pricePoints(harvest: string, at: number) {
  return Array.from({ length: 15 }, (_, i) => {
    const t = 2026 * 12 + 9 + i;
    const year = Math.floor(t / 12);
    const period = (t % 12) + 1;
    const value = `${year}-${String(period).padStart(2, "0")}` === harvest ? at : 50;
    return { year, period, value, lower: value - 4, upper: value + 4 };
  });
}

/** Production points 2026 Q3 to 2027 Q4, `tonnes` each. */
const quarterPoints = (tonnes: number) =>
  [[2026, 3], [2026, 4], [2027, 1], [2027, 2], [2027, 3], [2027, 4]].map(([year, period]) => ({ year, period, value: tonnes, lower: tonnes * 0.8, upper: tonnes * 1.2 }));

async function storeForecast(cropTypeId: number, series: "price" | "production" | "demand", area: string, points: object[]) {
  await prisma.cropForecast.create({
    data: {
      cropTypeId, series, area, method: "holt-winters", mape: 12, mapeHoltWinters: 12, mapeNaive: 18,
      lastYear: 2026, lastPeriod: series === "production" ? 2 : 9, observations: 120, points,
    },
  });
}

describe("loadMarket forecasts and what to plant now", () => {
  it("returns each crop's forecasts, demand estimate and supply gap, and ranks what to plant", async () => {
    // Harvest midpoint 75 days after Dec 9: February 2027.
    const dear = await createCropType({ name: "Dear crop", daysToHarvestMin: 60, daysToHarvestMax: 90 });
    const plain = await createCropType({ name: "Plain crop", daysToHarvestMin: 60, daysToHarvestMax: 90 });
    const noTime = await prisma.cropType.create({ data: { name: "No growing time" } });

    await storeForecast(dear.id, "price", "albay", pricePoints("2027-02", 62));
    await storeForecast(plain.id, "price", "bicol", pricePoints("2027-02", 50));
    await storeForecast(noTime.id, "price", "albay", pricePoints("2027-02", 90));
    await storeForecast(dear.id, "production", "albay", quarterPoints(100));
    // Estimated monthly demand: 200 t in February 2027, 50 t in the other months.
    await storeForecast(dear.id, "demand", "albay", pricePoints("2027-02", 200));
    await prisma.marketConsumption.createMany({
      data: [2018, 2019, 2020, 2021, 2022].map((year) => ({ cropTypeId: dear.id, year, perCapitaKg: 1, netFoodTonnes: 100_000 })),
    });

    // Two members' plantings already due in Plain crop's window; one outside it.
    const farmer = await createUser({ role: "farmer" });
    await createPlanting(farmer.id, { cropTypeId: plain.id, plantedOn: "2026-12-01", harvestStart: "2027-02-01", harvestEnd: "2027-02-20" });
    await createPlanting(farmer.id, { cropTypeId: plain.id, plantedOn: "2026-12-01", harvestStart: "2027-03-01", harvestEnd: "2027-03-20" });
    await createPlanting(farmer.id, { cropTypeId: plain.id, plantedOn: "2026-10-01", harvestStart: "2026-12-20", harvestEnd: "2027-01-05" });

    const market = await loadMarket(NOW);

    const row = market.rows.find((r) => r.crop.id === dear.id)!;
    expect(row.forecast!.price).toMatchObject({ area: "albay", method: "holt-winters", mape: 12, lastMonth: "2026-09", observations: 120 });
    expect(row.forecast!.production!.points[0]).toEqual({ year: 2026, quarter: 3, value: 100, lower: 80, upper: 120 });
    // Demand: 2021 to 2027 (5 years back to next year); 2023 on projected.
    const years = row.forecast!.demand!.years;
    expect(row.forecast!.demand!.area).toBe("albay");
    expect(years.map((d) => d.year)).toEqual([2021, 2022, 2023, 2024, 2025, 2026, 2027]);
    expect(years.find((d) => d.year === 2027)).toMatchObject({ perCapitaKg: 1, projected: true, tonnes: Math.round(populationIn("albay", 2027) / 1000) });
    // Monthly: 100 t a quarter is about 33.3 t a month; February's demand is 200 t.
    expect(row.forecast!.demandMonthly).toMatchObject({ area: "albay", lastMonth: "2026-09" });
    expect(row.forecast!.supplyMonthly![0]).toEqual({ month: "2026-07", value: 33.3 });
    const feb = row.forecast!.gaps!.find((g) => g.month === "2027-02")!;
    const share = Math.round(((200 - 100 / 3) / 200) * 1000) / 1000;
    expect(feb).toEqual({ month: "2027-02", area: "albay", demandTonnes: 200, supplyTonnes: 33, share });

    expect(market.rows.find((r) => r.crop.id === plain.id)!.forecast).toMatchObject({ production: null, demand: null, demandMonthly: null, gaps: null });

    expect(market.plantNow.map((p) => p.crop)).toEqual(["Dear crop", "Plain crop"]);
    const [first, second] = market.plantNow;
    expect(first).toMatchObject({ harvest: { from: "2027-02-07", to: "2027-03-09", month: "2027-02" }, price: { value: 62, index: 122 }, plantedForWindow: 0 });
    expect(first.reasons).toContain(`In February 2027, Albay is expected to grow about ${Math.round(share * 100)}% less than it eats (estimate).`);
    expect(second).toMatchObject({ plantedForWindow: 2, price: { area: "bicol", index: 100 } });
    expect(second.score).toBeCloseTo(-0.1, 3);
    expect(market.forecastSource.population).toContain("Census");
  });

  it("scores the harvest month by its 5-year seasonal pattern in the forecast's area", async () => {
    const crop = await createCropType({ name: "Seasonal crop", daysToHarvestMin: 60, daysToHarvestMax: 90 });
    await storeForecast(crop.id, "price", "albay", pricePoints("2027-02", 50));
    // 2022 to 2026 in Albay: February 20% above the rest of the year; 2021 (too old) and Bicol ignored.
    const data = [];
    for (const year of [2021, 2022, 2023, 2024, 2025, 2026])
      for (let month = 1; month <= 12; month++) data.push({ cropTypeId: crop.id, area: "albay", year, month, pricePerKg: month === 2 ? (year === 2021 ? 500 : 60) : 50 });
    for (let month = 1; month <= 12; month++) data.push({ cropTypeId: crop.id, area: "bicol", year: 2025, month, pricePerKg: month === 2 ? 10 : 50 });
    // March has figures in only two years: no pattern for it.
    await prisma.marketPrice.createMany({ data: data.filter((d) => !(d.month === 3 && d.year < 2025)) });

    const market = await loadMarket(NOW);
    const seasonal = market.rows.find((r) => r.crop.id === crop.id)!.forecast!.seasonal!;
    expect(seasonal[1]).toBeCloseTo((60 / (50 * 11 + 60)) * 12 * 100, 0);
    expect(seasonal[2]).toBeNull();
    expect(market.plantNow[0]).toMatchObject({ crop: "Seasonal crop", seasonalIndex: Math.round(seasonal[1]!) });
    expect(market.plantNow[0].score).toBeCloseTo((seasonal[1]! - 100) / 100, 2);
  });

  it("works with no forecasts at all", async () => {
    await createCropType();
    const market = await loadMarket(NOW);
    expect(market.plantNow).toEqual([]);
    expect(market.rows[0].forecast).toBeNull();
    expect(market.demandRanking).toEqual({ months: [], crops: [] });
  });

  it("ranks every crop's demand forecast for the next 12 months on Albay's population", async () => {
    const corn = await createCropType({ name: "Corn ranked" });
    const potato = await createCropType({ name: "Potato ranked" });
    await storeForecast(corn.id, "demand", "albay", pricePoints("2027-02", 200)); // 50 t a month, 200 t in February
    await storeForecast(potato.id, "demand", "philippines", pricePoints("2027-01", 9000)); // national: 9,000 t in January, about 110 t in Albay

    const { demandRanking } = await loadMarket(NOW);

    expect(demandRanking.months[0]).toBe("2026-12");
    expect(demandRanking.months).toHaveLength(12);
    expect(demandRanking.crops.map((c) => c.name)).toEqual(["Corn ranked", "Potato ranked"]);
    expect(demandRanking.crops[0]).toMatchObject({ cropTypeId: corn.id, total: 750 });
    expect(demandRanking.crops[0].values[2]).toBe(200);
    const albayShare = populationIn("albay", 2027) / populationIn("philippines", 2027);
    expect(demandRanking.crops[1].values[1]).toBeCloseTo(9000 * albayShare, 0);
    expect(demandRanking.crops[1].values[0]).toBeCloseTo(50 * populationIn("albay", 2026) / populationIn("philippines", 2026), 0);
  });
});
