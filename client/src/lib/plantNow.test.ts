import { describe, expect, it } from "vitest";
import { COOP_WEIGHT, GAP_WEIGHT, IN_SEASON, OUT_OF_SEASON, PLANTED_CAP, plantNow, plantNowPick, type MonthPoint, type PlantNowInput } from "./plantNow";

const TODAY = "2026-12-09";

/** Monthly forecast points from Oct 2026 to Dec 2027; `bump` maps "YYYY-MM" to a price. */
function points(bump: Record<string, number> = {}): MonthPoint[] {
  return Array.from({ length: 15 }, (_, i) => {
    const t = 2026 * 12 + 9 + i;
    const year = Math.floor(t / 12);
    const period = (t % 12) + 1;
    const value = bump[`${year}-${String(period).padStart(2, "0")}`] ?? 50;
    return { year, period, value, lower: value - 5, upper: value + 5 };
  });
}

function input(over: Partial<PlantNowInput> = {}, crop: Partial<PlantNowInput["crop"]> = {}): PlantNowInput {
  return {
    crop: { id: 1, name: "Ampalaya", daysToHarvestMin: 60, daysToHarvestMax: 90, plantingMonths: [], ...crop },
    price: { area: "albay", mape: 15, points: points() },
    seasonal: null,
    gaps: null,
    signal: "not-enough-data",
    plantedForWindow: 0,
    ...over,
  };
}

describe("plantNowPick", () => {
  it("dates the harvest from today and the crop's growing time", () => {
    const p = plantNowPick(input(), TODAY)!;
    // Midpoint 75 days after Dec 9: Feb 22, 2027.
    expect(p.harvest).toEqual({ from: "2027-02-07", to: "2027-03-09", month: "2027-02" });
    expect(p.reasons[0]).toBe("Plant now, harvest around February 2027.");
  });

  it("scores the price at harvest against the coming year's average", () => {
    // Feb 2027 at 62 among eleven other months at 50: average 51, index 122.
    const p = plantNowPick(input({ price: { area: "albay", mape: 15, points: points({ "2027-02": 62 }) } }), TODAY)!;
    expect(p.price).toMatchObject({ value: 62, lower: 57, upper: 67, index: 122, area: "albay" });
    expect(p.score).toBeCloseTo(62 / 51 - 1, 3);
    expect(p.reasons[1]).toBe("The price forecast for Albay is 22% above its usual at harvest.");
    expect(p.seasonalIndex).toBeNull();
  });

  it("prefers the crop's 5-year seasonal pattern to a single forecast month", () => {
    // The forecast says February is 22% dear, but over 5 years February ran 8% below the average.
    const seasonal = [100, 92, 105, null, null, null, null, null, null, null, null, null];
    const p = plantNowPick(input({ seasonal, price: { area: "albay", mape: 55, points: points({ "2027-02": 62 }) } }), TODAY)!;
    expect(p.seasonalIndex).toBe(92);
    expect(p.price.index).toBe(122);
    expect(p.score).toBeCloseTo(-0.08, 3);
    expect(p.reasons[1]).toBe("Over the last 5 years, February prices in Albay averaged 8% below the year's average.");
    expect(p.reasons.join(" ")).not.toContain("off by"); // the uncertain forecast isn't what scored it
    // A month with too few years falls back to the forecast.
    const q = plantNowPick(input({ seasonal: Array(12).fill(null) }), TODAY)!;
    expect(q.seasonalIndex).toBeNull();
    expect(plantNowPick(input({ seasonal: [100, 101, ...Array(10).fill(null)] }), TODAY)!.reasons[1]).toBe(
      "February prices in Albay are usually about the year's average.",
    );
  });

  it("counts an uncertain price forecast for half", () => {
    const p = plantNowPick(input({ price: { area: "bicol", mape: 55, points: points({ "2027-02": 62 }) } }), TODAY)!;
    expect(p.score).toBeCloseTo((62 / 51 - 1) / 2, 3);
    expect(p.reasons.join(" ")).toContain("off by 55% when tested");
    expect(p.reasons[1]).toBe("The price forecast for the Bicol region is 22% above its usual at harvest.");
  });

  it("adds the supply gap, the cooperative's signal, plantings already due and the season", () => {
    const gaps = [
      { month: "2027-01", area: "albay" as const, demandTonnes: 1000, supplyTonnes: 100, share: 0.9 },
      { month: "2027-02", area: "albay" as const, demandTonnes: 1000, supplyTonnes: 600, share: 0.4 },
    ];
    const p = plantNowPick(input({ gaps, signal: "demand-above-supply", plantedForWindow: 2 }, { plantingMonths: [11, 12, 1] }), TODAY)!;
    expect(p.score).toBeCloseTo(GAP_WEIGHT * 0.4 + COOP_WEIGHT - 0.1 + IN_SEASON, 3);
    expect(p.inSeason).toBe(true);
    expect(p.reasons).toEqual([
      "Plant now, harvest around February 2027.",
      "The price forecast for Albay is about usual at harvest.",
      "In February 2027, Albay is expected to grow about 40% less than it eats (estimate).",
      "Cooperative customers are buying more than members plan to harvest.",
      "2 member plantings are already due around then.",
      "This is one of its usual planting months.",
    ]);
  });

  it("marks oversupply, many plantings and an unusual planting month against the crop", () => {
    const gaps = [{ month: "2027-02", area: "philippines" as const, demandTonnes: 1000, supplyTonnes: 1500, share: -0.5 }];
    const p = plantNowPick(input({ gaps, signal: "oversupply", plantedForWindow: 9 }, { plantingMonths: [5, 6] }), TODAY)!;
    expect(p.score).toBeCloseTo(GAP_WEIGHT * -0.5 - COOP_WEIGHT - PLANTED_CAP + OUT_OF_SEASON, 3);
    expect(p.inSeason).toBe(false);
    expect(p.reasons).toContain("In February 2027, the Philippines is expected to grow more than it eats (estimate).");
    expect(p.reasons).toContain("Not its usual planting month.");
  });

  it("says when the area grows almost none of what it eats that month", () => {
    const gaps = [{ month: "2027-02", area: "albay" as const, demandTonnes: 300, supplyTonnes: 0, share: 1 }];
    expect(plantNowPick(input({ gaps }), TODAY)!.reasons).toContain("In February 2027, Albay is expected to grow almost none of what it eats (estimate).");
  });

  it("leaves out crops it can't date or price", () => {
    expect(plantNowPick(input({}, { daysToHarvestMin: null }), TODAY)).toBeNull();
    expect(plantNowPick(input({ price: null }), TODAY)).toBeNull();
    // Harvest past the forecast's last month (Dec 2027).
    expect(plantNowPick(input({}, { daysToHarvestMin: 400, daysToHarvestMax: 500 }), TODAY)).toBeNull();
  });
});

describe("plantNow", () => {
  it("ranks the crops best first", () => {
    const list = plantNow(
      [
        input({}, { id: 1, name: "Usual" }),
        input({ price: { area: "albay", mape: 10, points: points({ "2027-02": 70 }) } }, { id: 2, name: "Dear" }),
        input({ price: { area: "albay", mape: 10, points: points({ "2027-02": 30 }) } }, { id: 3, name: "Cheap" }),
        input({ price: null }, { id: 4, name: "No forecast" }),
      ],
      TODAY,
    );
    expect(list.map((p) => p.crop)).toEqual(["Dear", "Usual", "Cheap"]);
  });
});
