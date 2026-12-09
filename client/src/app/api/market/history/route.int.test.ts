import { describe, expect, it } from "vitest";
import { GET } from "./route";
import { prisma } from "@/lib/prisma";
import { createCropType, createUser, request, type SessionUser } from "@/test-utils/integration/helpers";

const history = (as: SessionUser, id: number | string) => GET(request(`/api/market/history?cropTypeId=${id}`, { as }));

describe("GET /api/market/history", () => {
  it("is for staff and farmers, and needs a crop that exists", async () => {
    const crop = await createCropType();
    expect((await history(await createUser(), crop.id)).status).toBe(403);
    const farmer = await createUser({ role: "farmer" });
    expect((await history(farmer, "x")).status).toBe(400);
    expect((await history(farmer, 999999)).status).toBe(404);
    for (const role of ["farmer", "manager", "admin"] as const) expect((await history(await createUser({ role }), crop.id)).status).toBe(200);
  });

  it("returns the last five years in the areas the forecasts use", async () => {
    const crop = await createCropType();
    const prices = [];
    for (let t = 2015 * 12; t <= 2026 * 12 + 8; t++) // Jan 2015 to Sep 2026
      prices.push({ cropTypeId: crop.id, area: "bicol", year: Math.floor(t / 12), month: (t % 12) + 1, pricePerKg: 40 });
    prices.push({ cropTypeId: crop.id, area: "albay", year: 2026, month: 9, pricePerKg: 99 }); // not the forecast's area
    await prisma.marketPrice.createMany({ data: prices });
    const quarters = [];
    for (let t = 2015 * 4; t <= 2026 * 4 + 1; t++) quarters.push({ cropTypeId: crop.id, area: "albay", year: Math.floor(t / 4), quarter: (t % 4) + 1, tonnes: 10 });
    await prisma.marketProduction.createMany({ data: quarters });
    await prisma.cropForecast.create({
      data: { cropTypeId: crop.id, series: "price", area: "bicol", method: "holt-winters", mape: 10, mapeHoltWinters: 10, mapeNaive: 12, lastYear: 2026, lastPeriod: 9, observations: 141, points: [] },
    });

    const body = await (await history(await createUser({ role: "farmer" }), crop.id)).json();
    expect(body.crop).toEqual({ id: crop.id, name: crop.name });
    expect(body.price.area).toBe("bicol");
    expect(body.price.points).toHaveLength(60);
    expect(body.price.points[0]).toEqual({ month: "2021-10", value: 40 });
    expect(body.price.points.at(-1)).toEqual({ month: "2026-09", value: 40 });
    // No production forecast: Albay.
    expect(body.production.area).toBe("albay");
    expect(body.production.points).toHaveLength(24);
    expect(body.production.points[0]).toEqual({ year: 2020, quarter: 3, tonnes: 10 });
  });
});
