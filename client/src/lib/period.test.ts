import { describe, expect, it } from "vitest";
import { isDayPeriod, parsePeriod, periodLabel, periodOptions, phDayKey, phMonthKey, reportPeriodChoices } from "./period";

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
  it("a day runs from midnight to midnight in the Philippines", () => {
    const p = parsePeriod("2026-11-05")!;
    expect(p.key).toBe("2026-11-05");
    expect(p.from.toISOString()).toBe("2026-11-04T16:00:00.000Z");
    expect(p.to.toISOString()).toBe("2026-11-05T16:00:00.000Z");
    expect(parsePeriod("2026-12-31")!.to.toISOString()).toBe("2026-12-31T16:00:00.000Z");
    expect(isDayPeriod("2026-11-05")).toBe(true);
    expect(isDayPeriod("2026-11")).toBe(false);
  });
  it("anything else means all time", () => {
    for (const k of [null, undefined, "", "all", "2026-13", "2026-1", "26", "1999", "2026-02-30", "2026-11-5", "2026-11-32"])
      expect(parsePeriod(k)).toBeNull();
  });
});

describe("phMonthKey", () => {
  it("counts in Philippine time", () => {
    expect(phMonthKey(new Date("2026-10-31T16:30:00Z"))).toBe("2026-11");
    expect(phMonthKey(new Date("2026-10-31T15:59:00Z"))).toBe("2026-10");
  });
});

describe("phDayKey", () => {
  it("counts in Philippine time", () => {
    expect(phDayKey(new Date("2026-11-04T16:30:00Z"))).toBe("2026-11-05");
    expect(phDayKey(new Date("2026-11-04T15:59:00Z"))).toBe("2026-11-04");
  });
  it("labels a day in full", () => {
    expect(periodLabel("2026-11-05")).toMatch(/November 5, 2026/);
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

describe("report period choices", () => {
  it("start with Today, then a picked day, then years and months", () => {
    const keys = (current: string | null) => reportPeriodChoices(["2026-11"], "2026-12-12", current).map((o) => o.key);
    expect(reportPeriodChoices([], "2026-12-12", null)[0].label).toMatch(/^Today \(Dec 12\)$/);
    expect(keys(null)).toEqual(["2026-12-12", "2026", "2026-11"]);
    expect(keys("2026-12-12")).toEqual(["2026-12-12", "2026", "2026-11"]);
    expect(keys("2026-11-05")).toEqual(["2026-12-12", "2026-11-05", "2026", "2026-11"]);
    expect(keys("2026-11")).toEqual(["2026-12-12", "2026", "2026-11"]);
  });
});
