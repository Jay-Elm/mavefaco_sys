import { describe, expect, it } from "vitest";
import { GET } from "./route";
import { prisma } from "@/lib/prisma";
import { parsePeriod, phMonthKey } from "@/lib/period";
import { addDays, fromDateString, todayPH } from "@/lib/planting";
import { createIdSubmission, createPlanting, createProduct, createUser, request, type SessionUser } from "@/test-utils/integration/helpers";

const overview = (as: SessionUser) => GET(request("/api/farmer/overview", { as }));

async function order(
  customerId: number,
  productId: number,
  amount: number,
  data: { status?: string; paymentMethod?: string; paymentStatus?: string; deliveryMethod?: string; createdAt?: Date } = {},
) {
  return prisma.order.create({
    data: { customerId, totalAmount: amount, ...data, items: { create: [{ productId, quantity: 1, price: amount }] } },
  });
}

describe("GET /api/farmer/overview", () => {
  it("counts what needs the farmer, this month's sales and profit, orders, harvests and listings", async () => {
    const farmer = await createUser({ role: "farmer" });
    const customer = await createUser({ role: "customer" });
    const today = todayPH();

    const tomato = await createProduct(farmer.id, { name: "Tomato", stock: 20 });
    await createProduct(farmer.id, { stock: 0 }); // out of stock
    await createProduct(farmer.id, { stock: 3 }); // low
    await createProduct(farmer.id, { approved: false }); // waiting for review
    const suspended = await createProduct(farmer.id, { approved: false });
    await prisma.product.update({ where: { id: suspended.id }, data: { suspendedAt: new Date() } });

    await order(customer.id, tomato.id, 300, { status: "delivered" }); // today
    const lastMonth = parsePeriod(phMonthKey(new Date(parsePeriod(phMonthKey(new Date()))!.from.getTime() - 86_400_000)))!;
    await order(customer.id, tomato.id, 100, { status: "delivered", createdAt: new Date(lastMonth.from.getTime() + 86_400_000) });
    await order(customer.id, tomato.id, 50); // new, cash
    await order(customer.id, tomato.id, 60, { status: "confirmed" }); // cash, ready to go
    await order(customer.id, tomato.id, 70, { status: "confirmed", paymentMethod: "gcash", paymentStatus: "submitted" }); // payment to check
    await order(customer.id, tomato.id, 80, { status: "cancelled", paymentMethod: "gcash", paymentStatus: "refund_due" });

    // Another farmer's sale never counts.
    const other = await createUser({ role: "farmer" });
    await order(customer.id, (await createProduct(other.id)).id, 999, { status: "delivered" });

    await createPlanting(farmer.id, { harvestStart: addDays(today, -2), harvestEnd: addDays(today, 5) }); // ready
    const late = await createPlanting(farmer.id, { harvestStart: addDays(today, -20), harvestEnd: addDays(today, -1) }); // overdue
    await createPlanting(farmer.id, { harvestStart: addDays(today, 7), harvestEnd: addDays(today, 20) }); // soon
    await createPlanting(farmer.id, { harvestStart: addDays(today, 40), harvestEnd: addDays(today, 60) }); // later
    await prisma.cropLog.create({ data: { plantingId: late.id, type: "pest_disease", note: "aphids", observedOn: fromDateString(addDays(today, -1)) } });
    await prisma.cropLog.create({ data: { plantingId: late.id, type: "note", note: "weeded", observedOn: fromDateString(today) } });
    await prisma.plantingExpense.create({ data: { plantingId: late.id, category: "seeds", amount: 120, spentOn: fromDateString(today) } });
    await prisma.message.create({ data: { senderId: customer.id, receiverId: farmer.id, content: "Hello" } });

    const res = await overview(farmer);
    expect(res.status).toBe(200);
    const d = await res.json();

    expect(d.attention).toEqual({
      newOrders: 1,
      paymentsToCheck: 1,
      readyToHandOver: 1,
      refundsOwed: 1,
      unreadMessages: 1,
      harvestNow: 1,
      overdue: 1,
      outOfStock: 1,
      lowStock: 1,
      suspended: 1,
      pendingReview: 1,
      id: "missing",
    });
    expect(d.sales.thisMonth).toMatchObject({ revenue: 300, transactions: 1, expenses: 120, profit: 180 });
    expect(d.sales.lastMonth).toMatchObject({ revenue: 100, transactions: 1 });
    expect(d.sales.today).toMatchObject({ revenue: 300, transactions: 1 });
    expect(d.activeOrders.map((o: { amount: number }) => o.amount).sort()).toEqual([50, 60, 70]);
    expect(d.crops.growing).toBe(4);
    expect(d.crops.nextHarvests.map((p: { attention: string | null }) => p.attention)).toEqual(["overdue", "harvest-now", null]);
    expect(d.crops.problems).toEqual([expect.objectContaining({ type: "pest_disease", plantingId: late.id })]);
    expect(d.products).toMatchObject({ live: 3, total: 5, topThisMonth: { name: "Tomato", revenue: 300 } });
  });

  it("is the farmer's own: other roles are refused", async () => {
    expect((await overview(await createUser({ role: "customer" }))).status).toBe(403);
    expect((await overview(await createUser({ role: "admin" }))).status).toBe(403);
    expect((await GET(request("/api/farmer/overview"))).status).toBe(401);
  });

  it("knows an ID waiting for review, and a verified farmer has nothing to do there", async () => {
    const waiting = await createUser({ role: "farmer" });
    await createIdSubmission(waiting.id);
    expect((await (await overview(waiting)).json()).attention.id).toBe("in_review");

    const verified = await createUser({ role: "farmer" });
    await prisma.user.update({ where: { id: verified.id }, data: { verified: true } });
    const d = await (await overview(verified)).json();
    expect(d.attention.id).toBe("verified");
    expect(d.products.topThisMonth).toBeNull();
    expect(d.activeOrders).toEqual([]);
  });
});
