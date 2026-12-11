import { describe, expect, it } from "vitest";
import { GET as farmerReport } from "./route";
import { GET as marketReport } from "./market/route";
import { GET as staffReport } from "@/app/api/admin/reports/route";
import { POST as addExpense } from "@/app/api/farmer/plantings/[id]/expenses/route";
import { DELETE as removeExpense } from "@/app/api/farmer/plantings/[id]/expenses/[expenseId]/route";
import { GET as plantingDetail, DELETE as deletePlanting } from "@/app/api/farmer/plantings/[id]/route";
import { prisma } from "@/lib/prisma";
import { createCropType, createPlanting, createProduct, createUser, params, request, type SessionUser } from "@/test-utils/integration/helpers";

const expense = (as: SessionUser, plantingId: number, body: Record<string, unknown>) =>
  addExpense(request(`/api/farmer/plantings/${plantingId}/expenses`, { method: "POST", as, body }), params({ id: String(plantingId) }));

async function sale(customerId: number, productId: number, quantity: number, price: number, createdAt = new Date("2026-11-10T02:00:00Z")) {
  return prisma.order.create({
    data: { customerId, totalAmount: price * quantity, status: "delivered", createdAt, items: { create: [{ productId, quantity, price }] } },
  });
}

describe("planting expenses", () => {
  it("are recorded on the farmer's own plantings only, and checked", async () => {
    const farmer = await createUser({ role: "farmer" });
    const planting = await createPlanting(farmer.id);

    const res = await expense(farmer, planting.id, { category: "fertilizer", amount: "450.50", spentOn: "2026-11-02", note: "2 sacks of urea" });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ category: "fertilizer", amount: 450.5, spentOn: "2026-11-02", note: "2 sacks of urea" });

    const detail = await (await plantingDetail(request(`/api/farmer/plantings/${planting.id}`, { as: farmer }), params({ id: String(planting.id) }))).json();
    expect(detail.expenses).toEqual([expect.objectContaining({ amount: 450.5, spentOn: "2026-11-02" })]);

    for (const bad of [
      { category: "jewelry", amount: 10, spentOn: "2026-11-02" },
      { category: "seeds", amount: 0, spentOn: "2026-11-02" },
      { category: "seeds", amount: 1.234, spentOn: "2026-11-02" },
      { category: "seeds", amount: 10, spentOn: "2999-01-01" },
    ])
      expect((await expense(farmer, planting.id, bad)).status).toBe(400);

    const stranger = await createUser({ role: "farmer" });
    expect((await expense(stranger, planting.id, { category: "seeds", amount: 10, spentOn: "2026-11-02" })).status).toBe(404);
    expect((await expense(await createUser({ role: "manager" }), planting.id, { category: "seeds", amount: 10, spentOn: "2026-11-02" })).status).toBe(403);

    const [saved] = await prisma.plantingExpense.findMany({ where: { plantingId: planting.id } });
    const del = (as: SessionUser) =>
      removeExpense(request(`/api/farmer/plantings/${planting.id}/expenses/${saved.id}`, { method: "DELETE", as }), params({ id: String(planting.id), expenseId: String(saved.id) }));
    expect((await del(stranger)).status).toBe(404);
    expect((await del(farmer)).status).toBe(200);
    expect(await prisma.plantingExpense.count({ where: { plantingId: planting.id } })).toBe(0);
  });

  it("go with their planting", async () => {
    const farmer = await createUser({ role: "farmer" });
    const planting = await createPlanting(farmer.id);
    await expense(farmer, planting.id, { category: "seeds", amount: 100, spentOn: "2026-11-02" });
    await deletePlanting(request(`/api/farmer/plantings/${planting.id}`, { method: "DELETE", as: farmer }), params({ id: String(planting.id) }));
    expect(await prisma.plantingExpense.count({ where: { plantingId: planting.id } })).toBe(0);
  });
});

describe("profit", () => {
  it("is each crop's sales minus its expenses, for the farmer and as staff totals", async () => {
    const farmer = await createUser({ role: "farmer" });
    const customer = (await createUser()).id;
    const tomato = await createCropType({ name: "Tomato" });
    const listing = await createProduct(farmer.id, { name: "Red tomatoes" });
    await prisma.product.update({ where: { id: listing.id }, data: { cropTypeId: tomato.id } });
    const planting = await createPlanting(farmer.id, { cropTypeId: tomato.id });
    await sale(customer, listing.id, 10, 50); // 500
    await expense(farmer, planting.id, { category: "seeds", amount: 120, spentOn: "2026-11-01" });
    await expense(farmer, planting.id, { category: "labor", amount: 80, spentOn: "2026-11-15" });
    await expense(farmer, planting.id, { category: "labor", amount: 999, spentOn: "2026-10-31" }); // other month

    const mine = await (await farmerReport(request("/api/farmer/reports?period=2026-11", { as: farmer }))).json();
    expect(mine.summary).toMatchObject({ revenue: 500, expenses: 200, profit: 300 });
    expect(mine.profitByCrop).toEqual([{ crop: "Tomato", sales: 500, expenses: 200, profit: 300 }]);
    expect(mine.expensesByCategory).toEqual([{ category: "seeds", amount: 120 }, { category: "labor", amount: 80 }]);
    const day = await (await farmerReport(request("/api/farmer/reports?period=2026-11-15", { as: farmer }))).json();
    expect(day.summary).toMatchObject({ revenue: 0, expenses: 80, profit: -80 });

    const staff = await (await staffReport(request("/api/admin/reports?period=2026-11", { as: await createUser({ role: "admin" }) }))).json();
    expect(staff.summary).toMatchObject({ totalExpenses: 200, profit: 300 });
    expect(staff.farmerPerformance.find((f: { id: number }) => f.id === farmer.id)).toMatchObject({ revenue: 500, expenses: 200, profit: 300 });
  });
});

describe("market report for farmers", () => {
  it("shows what sells and what is coming in across the cooperative, without naming anyone", async () => {
    const seller = await createUser({ role: "farmer", name: "Hidden Seller" });
    const buyer = await createUser({ name: "Hidden Buyer" });
    const eggplant = await createCropType({ name: "Eggplant" });
    const listing = await createProduct(seller.id, { name: "Secret Listing Name" });
    await prisma.product.update({ where: { id: listing.id }, data: { cropTypeId: eggplant.id } });
    await sale(buyer.id, listing.id, 3, 40);
    await createPlanting(seller.id, { cropTypeId: eggplant.id, expectedYield: 70 });

    const res = await marketReport(request("/api/farmer/reports/market", { as: await createUser({ role: "farmer" }) }));
    expect(res.status).toBe(200);
    const text = await res.text();
    const body = JSON.parse(text);
    expect(body.demand).toEqual(expect.arrayContaining([expect.objectContaining({ crop: "Eggplant", quantity: 3, orders: 1 })]));
    expect(body.supply.crops).toEqual(expect.arrayContaining([expect.objectContaining({ cropType: { id: eggplant.id, name: "Eggplant" } })]));
    for (const secret of ["Hidden Seller", "Hidden Buyer", "Secret Listing Name", "120", "plantings", "farmer"]) expect(text).not.toContain(secret);

    for (const role of ["customer", "admin"] as const)
      expect((await marketReport(request("/api/farmer/reports/market", { as: await createUser({ role }) }))).status).toBe(403);
  });
});
