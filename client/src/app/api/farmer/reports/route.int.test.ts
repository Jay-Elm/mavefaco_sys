import { describe, expect, it } from "vitest";
import { GET } from "./route";
import { prisma } from "@/lib/prisma";
import { createProduct, createUser, request, type SessionUser } from "@/test-utils/integration/helpers";

type Report = {
  summary: { revenue: number; transactions: number; ordersPlaced: number };
  ordersByStatus: { status: string; count: number }[];
  salesByDay: { day: string; orders: number; transactions: number; revenue: number }[];
  productSales: { name: string; unitsSold: number; revenue: number; transactions: number }[];
  lines: { orderId: number; product: string; status: string; lineTotal: number }[];
};
const report = async (as: SessionUser, period?: string) =>
  GET(request(`/api/farmer/reports${period ? `?period=${period}` : ""}`, { as }));

async function order(customerId: number, productId: number, quantity: number, price: number, status: string, createdAt: Date) {
  return prisma.order.create({
    data: { customerId, totalAmount: price * quantity, status, createdAt, items: { create: [{ productId, quantity, price }] } },
  });
}

describe("GET /api/farmer/reports", () => {
  it("counts only the farmer's own sales: delivered orders as transactions and revenue", async () => {
    const farmer = await createUser({ role: "farmer" });
    const other = await createUser({ role: "farmer", name: "Other Farmer" });
    const customer = (await createUser()).id;
    const pechay = await createProduct(farmer.id, { name: "Pechay" });
    const okra = await createProduct(farmer.id, { name: "Okra" });
    const theirs = await createProduct(other.id, { name: "Secret Squash" });
    // Nov 5 in Manila (Nov 4, 23:00 UTC).
    await order(customer, pechay.id, 2, 30, "delivered", new Date("2026-11-04T23:00:00Z"));
    await order(customer, okra.id, 1, 50, "cancelled", new Date("2026-11-05T02:00:00Z"));
    await order(customer, pechay.id, 1, 30, "delivered", new Date("2026-11-20T02:00:00Z"));
    await order(customer, theirs.id, 9, 99, "delivered", new Date("2026-11-05T02:00:00Z"));

    const res = await report(farmer);
    expect(res.status).toBe(200);
    const all = (await res.json()) as Report;
    expect(all.summary).toMatchObject({ revenue: 90, transactions: 2, ordersPlaced: 3 });
    expect(all.ordersByStatus).toEqual([{ status: "delivered", count: 2 }, { status: "cancelled", count: 1 }]);
    expect(all.productSales).toEqual([
      expect.objectContaining({ name: "Pechay", unitsSold: 3, revenue: 90, transactions: 2 }),
      expect.objectContaining({ name: "Okra", unitsSold: 0, revenue: 0, transactions: 0 }),
    ]);
    expect(all.lines).toHaveLength(3);
    expect(JSON.stringify(all)).not.toContain("Secret Squash");

    const day = (await (await report(farmer, "2026-11-05")).json()) as Report;
    expect(day.summary).toMatchObject({ revenue: 60, transactions: 1, ordersPlaced: 2 });
    expect(day.salesByDay).toEqual([{ day: "2026-11-05", orders: 2, transactions: 1, revenue: 60 }]);
  });

  it("is for farmers only", async () => {
    expect((await GET(request("/api/farmer/reports"))).status).toBe(401);
    for (const role of ["customer", "manager", "admin"] as const)
      expect((await report(await createUser({ role }))).status).toBe(403);
  });
});
