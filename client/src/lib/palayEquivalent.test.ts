import { describe, expect, it } from "vitest";
import { asCropWeight, MILLED_RICE_PER_PALAY } from "./palayEquivalent";

describe("asCropWeight", () => {
  it("turns PSA's milled rice into palay", () => {
    expect(asCropWeight("Rice", 136)).toBe(207.95);
    expect(asCropWeight("Rice", 65.4)).toBe(100);
  });
  it("matches PSA's own rice and palay figures for 2022", () => {
    // Supply Utilization Accounts rice production 12,921 thousand t; palay 19,756.5 thousand t.
    expect(12921 / 19756.5).toBeCloseTo(MILLED_RICE_PER_PALAY, 3);
  });
  it("leaves every other series and missing figures alone", () => {
    expect(asCropWeight("Corn", 25)).toBe(25);
    expect(asCropWeight("Rice", null)).toBeNull();
  });
});
