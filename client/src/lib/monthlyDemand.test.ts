import { describe, expect, it } from "vitest";
import { monthGap, monthIndex, monthlyDemand, monthlyShares, quartersToMonths } from "./monthlyDemand";
import { populationIn } from "./population";

const qi = (year: number, quarter: number) => year * 4 + quarter - 1;

describe("quartersToMonths", () => {
  it("keeps each quarter's total and leans its edge months toward the neighbours", () => {
    const m = quartersToMonths(new Map([[qi(2025, 1), 300], [qi(2025, 2), 600], [qi(2025, 3), 300]]));
    const q2 = [4, 5, 6].map((k) => m.get(monthIndex(2025, k))!);
    expect(q2[0] + q2[1] + q2[2]).toBeCloseTo(600, 6);
    // April and June lean down toward the smaller quarters around Q2.
    expect(q2[0]).toBeLessThan(q2[1]);
    expect(q2[2]).toBeLessThan(q2[1]);
    expect(q2[0]).toBeCloseTo(q2[2], 6);
    // January has no quarter before it: it stays at Q1's level side.
    const q1 = [1, 2, 3].map((k) => m.get(monthIndex(2025, k))!);
    expect(q1[0] + q1[1] + q1[2]).toBeCloseTo(300, 6);
    expect(q1[2]).toBeGreaterThan(q1[0]);
  });

  it("splits a lone quarter evenly and never goes below zero", () => {
    const m = quartersToMonths(new Map([[qi(2025, 1), 90]]));
    expect([1, 2, 3].map((k) => m.get(monthIndex(2025, k)))).toEqual([30, 30, 30]);
    const z = quartersToMonths(new Map([[qi(2025, 1), 0], [qi(2025, 2), 900]]));
    expect([...z.values()].every((v) => v >= 0)).toBe(true);
  });
});

describe("monthlyShares", () => {
  const flat = (years: number[], bump = 1) => {
    const q = new Map<number, number>();
    for (const y of years) for (let k = 1; k <= 4; k++) q.set(qi(y, k), k === 2 ? 100 * bump : 100);
    return quartersToMonths(q);
  };

  it("uses the year's own pattern when all 12 months are there", () => {
    const s = monthlyShares(flat([2024, 2025]), 2025)!;
    expect(s.own).toBe(true);
    expect(s.shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
  });

  it("borrows the average of earlier complete years for a year without one", () => {
    const s = monthlyShares(flat([2023, 2024, 2025], 3), 2026)!;
    expect(s.own).toBe(false);
    expect(s.shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    // Q2 is three times the other quarters: its months hold the biggest shares.
    expect(s.shares[4]).toBeGreaterThan(s.shares[0]);
    expect(monthlyShares(new Map(), 2026)).toBeNull();
  });
});

describe("monthlyDemand", () => {
  const consumption = [2020, 2021, 2022].map((year) => ({ year, perCapitaKg: 2 }));
  // National production: 2021 to 2022, plus 2023 Q1 only; Q3 double.
  const national = new Map<number, number>();
  for (const y of [2021, 2022]) for (let k = 1; k <= 4; k++) national.set(qi(y, k), k === 3 ? 200 : 100);
  national.set(qi(2023, 1), 100);

  it("spreads each year's demand by the national harvest pattern, up to the last month PSA covers", () => {
    const months = monthlyDemand(consumption, "albay", national, 2021);
    expect(months[0].index).toBe(monthIndex(2021, 1));
    expect(months.at(-1)!.index).toBe(monthIndex(2023, 3));
    const year = months.filter((m) => m.index >= monthIndex(2022, 1) && m.index <= monthIndex(2022, 12));
    const total = Math.round((2 * populationIn("albay", 2022)) / 1000);
    expect(year.reduce((s, m) => s + m.tonnes, 0)).toBeCloseTo(total, -1);
    // August (Q3, double harvest) is above February.
    expect(year[7].tonnes).toBeGreaterThan(year[1].tonnes * 1.5);
    expect(year.every((m) => !m.projected)).toBe(true);
    // 2023: consumption projected and the pattern borrowed.
    expect(months.filter((m) => m.index >= monthIndex(2023, 1)).every((m) => m.projected)).toBe(true);
  });

  it("is empty without national production or consumption", () => {
    expect(monthlyDemand(consumption, "albay", new Map(), 2021)).toEqual([]);
    expect(monthlyDemand([], "albay", national, 2021)).toEqual([]);
  });
});

describe("monthGap", () => {
  it("compares the month's demand with expected production", () => {
    expect(monthGap("2027-02", "albay", 200, 50)).toEqual({ month: "2027-02", area: "albay", demandTonnes: 200, supplyTonnes: 50, share: 0.75 });
    expect(monthGap("2027-02", "albay", 100, 500)!.share).toBe(-1);
    expect(monthGap("2027-02", "albay", 0, 50)).toBeNull();
  });
});
