import { describe, expect, it } from "vitest";
import { barScale, demandRanking, nextMonths, toAlbay } from "./demandRanking";
import { populationIn } from "./population";

const pt = (year: number, period: number, value: number) => ({ year, period, value, lower: value, upper: value });
/** Monthly points from Oct 2026 to Dec 2027, all `value`. */
const flat = (value: number) => [
  ...[10, 11, 12].map((m) => pt(2026, m, value)),
  ...Array.from({ length: 12 }, (_, k) => pt(2027, k + 1, value)),
];

describe("nextMonths", () => {
  it("runs 12 months from the current month across the year end", () => {
    const m = nextMonths("2026-12-12");
    expect(m).toHaveLength(12);
    expect(m[0]).toBe("2026-12");
    expect(m[1]).toBe("2027-01");
    expect(m[11]).toBe("2027-11");
  });
});

describe("toAlbay", () => {
  it("keeps Albay figures and scales other areas by population", () => {
    expect(toAlbay(100, "albay", 2027)).toBe(100);
    const ph = toAlbay(1000, "philippines", 2027);
    expect(ph).toBeCloseTo((1000 * populationIn("albay", 2027)) / populationIn("philippines", 2027), 6);
    expect(ph).toBeLessThan(20);
  });
});

describe("demandRanking", () => {
  it("ranks crops by their 12-month total after putting them on Albay's population", () => {
    const r = demandRanking(
      [
        { cropTypeId: 1, name: "Potato", area: "philippines", points: flat(1000) }, // about 12 t a month in Albay
        { cropTypeId: 2, name: "Corn", area: "albay", points: flat(50) },
        { cropTypeId: 3, name: "Tomato", area: "albay", points: flat(20) },
      ],
      "2026-12-12",
    );
    expect(r.months).toEqual(nextMonths("2026-12-12"));
    expect(r.crops.map((c) => c.name)).toEqual(["Corn", "Tomato", "Potato"]);
    expect(r.crops[0].total).toBe(600);
    expect(r.crops[0].values).toHaveLength(12);
  });

  it("leaves out months no crop has a figure for and crops without demand", () => {
    const r = demandRanking(
      [
        { cropTypeId: 1, name: "Corn", area: "albay", points: [pt(2026, 12, 5), pt(2027, 1, 6)] },
        { cropTypeId: 2, name: "Pili", area: "albay", points: [pt(2026, 12, 0)] },
      ],
      "2026-12-01",
    );
    expect(r.months).toEqual(["2026-12", "2027-01"]);
    expect(r.crops).toEqual([{ cropTypeId: 1, name: "Corn", values: [5, 6], total: 11 }]);
  });

  it("keeps a crop missing some months, with null there", () => {
    const r = demandRanking(
      [
        { cropTypeId: 1, name: "Corn", area: "albay", points: [pt(2026, 12, 5), pt(2027, 1, 6)] },
        { cropTypeId: 2, name: "Gabi", area: "albay", points: [pt(2027, 1, 2)] },
      ],
      "2026-12-01",
    );
    expect(r.crops[1]).toEqual({ cropTypeId: 2, name: "Gabi", values: [null, 2], total: 2 });
  });
});

describe("barScale", () => {
  it("is the largest value when no bar towers over the next", () => {
    expect(barScale([300, 120, 50])).toBe(300);
  });
  it("cuts a bar over three times the next: the scale is 1.25 times the next", () => {
    expect(barScale([313205, 31764, 13842])).toBeCloseTo(39705);
  });
  it("copes with one or no values", () => {
    expect(barScale([5])).toBe(5);
    expect(barScale([])).toBe(1);
  });
});
