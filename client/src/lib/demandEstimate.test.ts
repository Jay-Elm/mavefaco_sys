import { describe, expect, it } from "vitest";
import { demandIn, demandSeries, perCapitaIn, PROJECTION_LIMIT, supplyGap } from "./demandEstimate";
import { populationIn } from "./population";

const flat = [2018, 2019, 2020, 2021, 2022].map((year) => ({ year, perCapitaKg: 2 }));
const rising = [2018, 2019, 2020, 2021, 2022].map((year, i) => ({ year, perCapitaKg: 2 + 0.1 * i }));

describe("perCapitaIn", () => {
  it("uses PSA's figure for a published year", () => {
    expect(perCapitaIn(rising, 2020)).toEqual({ kg: 2.2, projected: false });
  });

  it("projects later years along the straight-line trend of the last 5", () => {
    const p = perCapitaIn(rising, 2024)!;
    expect(p.projected).toBe(true);
    expect(p.kg).toBeCloseTo(2.6, 10);
    expect(perCapitaIn(flat, 2027)).toEqual({ kg: 2, projected: true });
  });

  it("keeps a projection within the limit of the latest published figure", () => {
    const steep = [2020, 2021, 2022].map((year, i) => ({ year, perCapitaKg: 1 + i }));
    expect(perCapitaIn(steep, 2030)!.kg).toBeCloseTo(3 * (1 + PROJECTION_LIMIT), 10);
    const falling = [2020, 2021, 2022].map((year, i) => ({ year, perCapitaKg: 3 - i }));
    expect(perCapitaIn(falling, 2030)!.kg).toBeCloseTo(1 * (1 - PROJECTION_LIMIT), 10);
  });

  it("carries a single figure forward and guesses nothing else", () => {
    expect(perCapitaIn([{ year: 2022, perCapitaKg: 1.5 }], 2025)).toEqual({ kg: 1.5, projected: true });
    expect(perCapitaIn([], 2025)).toBeNull();
    expect(perCapitaIn(rising, 2010)).toBeNull();
    expect(perCapitaIn([{ year: 2018, perCapitaKg: 1 }, { year: 2022, perCapitaKg: 2 }], 2020)).toBeNull();
  });
});

describe("demandIn and demandSeries", () => {
  it("multiplies kilos per person by the area's population, in tonnes", () => {
    const d = demandIn(flat, "albay", 2022)!;
    expect(d).toMatchObject({ year: 2022, perCapitaKg: 2, projected: false, population: populationIn("albay", 2022) });
    expect(d.tonnes).toBe(Math.round((2 * populationIn("albay", 2022)) / 1000));
  });

  it("lists every year that can be estimated, marking projections", () => {
    const s = demandSeries(flat, "bicol", 2016, 2024);
    expect(s.map((d) => d.year)).toEqual([2018, 2019, 2020, 2021, 2022, 2023, 2024]);
    expect(s.filter((d) => d.projected).map((d) => d.year)).toEqual([2023, 2024]);
  });
});

describe("supplyGap", () => {
  it("is positive when the area grows less than it eats", () => {
    const demand = demandIn(flat, "albay", 2027)!.tonnes;
    const g = supplyGap(flat, "albay", 2027, demand / 4)!;
    expect(g.share).toBeCloseTo(0.75, 3);
    expect(g).toMatchObject({ area: "albay", demandTonnes: demand, projected: true });
  });

  it("is negative, down to -1, when it grows more", () => {
    const demand = demandIn(flat, "albay", 2022)!.tonnes;
    expect(supplyGap(flat, "albay", 2022, demand * 1.5)!.share).toBeCloseTo(-0.5, 3);
    expect(supplyGap(flat, "albay", 2022, demand * 10)!.share).toBe(-1);
  });

  it("needs both sides", () => {
    expect(supplyGap(flat, "albay", 2022, null)).toBeNull();
    expect(supplyGap([], "albay", 2022, 100)).toBeNull();
  });
});
