import { describe, expect, it } from "vitest";
import { parsePeriod, periodLabel, periodOptions, phMonthKey } from "./period";

describe("parsePeriod", () => {
  it("a month runs from midnight on the 1st in the Philippines", () => {
    const p = parsePeriod("2026-11")!;
    expect(p.from.toISOString()).toBe("2026-10-31T16:00:00.000Z");
    expect(p.to.toISOString()).toBe("2026-11-30T16:00:00.000Z");
  });
  it("December runs into the next year", () => {
    expect(parsePeriod("2026-12")!.to.toISOString()).toBe("2026-12-31T16:00:00.000Z");
  });
  it("a year is all twelve months", () => {
    const p = parsePeriod("2026")!;
    expect(p.from.toISOString()).toBe("2025-12-31T16:00:00.000Z");
    expect(p.to.toISOString()).toBe("2026-12-31T16:00:00.000Z");
  });
  it("anything else means all time", () => {
    for (const k of [null, undefined, "", "all", "2026-13", "2026-1", "26", "1999"]) expect(parsePeriod(k)).toBeNull();
  });
});

describe("phMonthKey", () => {
  it("counts in Philippine time", () => {
    expect(phMonthKey(new Date("2026-10-31T16:30:00Z"))).toBe("2026-11");
    expect(phMonthKey(new Date("2026-10-31T15:59:00Z"))).toBe("2026-10");
  });
});

describe("period options", () => {
  it("lists each year, then its months, newest first", () => {
    expect(periodOptions(["2025-12", "2026-11", "2026-02", "2026-11"])).toEqual([
      { key: "2026", label: "All of 2026" },
      { key: "2026-11", label: periodLabel("2026-11") },
      { key: "2026-02", label: periodLabel("2026-02") },
      { key: "2025", label: "All of 2025" },
      { key: "2025-12", label: periodLabel("2025-12") },
    ]);
    expect(periodLabel("2026-11")).toMatch(/November 2026/);
  });
});
