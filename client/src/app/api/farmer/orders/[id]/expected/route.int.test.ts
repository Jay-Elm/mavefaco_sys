import { describe, expect, it } from "vitest";
import { PUT } from "./route";
import { prisma } from "@/lib/prisma";
import { addDays, todayPH } from "@/lib/planting";
import { createUser, params, request, type SessionUser } from "@/test-utils/integration/helpers";
import { placedOrder } from "@/test-utils/integration/orders";

const setDate = (as: SessionUser | undefined, orderId: number, date: string | null, note?: string) =>
  PUT(request(`/api/farmer/orders/${orderId}/expected`, { method: "PUT", as, body: { date, note } }), params({ id: String(orderId) }));

const saved = async (id: number) => {
  const o = await prisma.order.findUniqueOrThrow({ where: { id } });
  return o.expectedOn ? o.expectedOn.toISOString().slice(0, 10) : null;
};

describe("PUT /api/farmer/orders/[id]/expected", () => {
  it("saves the date and tells the customer, worded for pickup", async () => {
    const { farmer, customer, order } = await placedOrder();
    const day = addDays(todayPH(), 3);

    const res = await setDate(farmer, order.id, day, "Come after 3 pm.");

    expect(res.status).toBe(200);
    expect(await saved(order.id)).toBe(day);
    const msg = await prisma.message.findFirstOrThrow({ where: { orderId: order.id, kind: "order_update" } });
    expect(msg.senderId).toBe(farmer.id);
    expect(msg.receiverId).toBe(customer.id);
    expect(msg.content).toMatch(/^Order #\d+ should be ready for pickup on \w{3}, \w{3} \d+\.\nNote from the farmer: Come after 3 pm\.$/);
    expect(await prisma.auditLog.count({ where: { action: "SET_ORDER_EXPECTED_DATE", entityId: order.id } })).toBe(1);
  });

  it("removes the date, and saving the same date again sends nothing", async () => {
    const { farmer, order } = await placedOrder({ status: "confirmed" });
    const day = addDays(todayPH(), 1);
    await setDate(farmer, order.id, day);
    await setDate(farmer, order.id, day);
    expect(await prisma.message.count({ where: { orderId: order.id } })).toBe(1);

    expect((await setDate(farmer, order.id, null)).status).toBe(200);
    expect(await saved(order.id)).toBeNull();
    expect(await prisma.message.count({ where: { orderId: order.id } })).toBe(2);
  });

  it("takes today up to 60 days ahead, and nothing else", async () => {
    const { farmer, order } = await placedOrder();
    const today = todayPH();

    expect((await setDate(farmer, order.id, addDays(today, -1))).status).toBe(400);
    expect((await setDate(farmer, order.id, addDays(today, 61))).status).toBe(400);
    expect((await setDate(farmer, order.id, "2026-02-30")).status).toBe(400);
    expect((await setDate(farmer, order.id, "soon")).status).toBe(400);
    expect(await saved(order.id)).toBeNull();

    expect((await setDate(farmer, order.id, today)).status).toBe(200);
    expect((await setDate(farmer, order.id, addDays(today, 60))).status).toBe(200);
  });

  it("only before shipping", async () => {
    for (const status of ["shipped", "delivered", "cancelled"]) {
      const { farmer, order } = await placedOrder({ status });
      expect((await setDate(farmer, order.id, todayPH())).status).toBe(400);
    }
  });

  it("only the order's own farmer", async () => {
    const { customer, order } = await placedOrder();

    expect((await setDate(undefined, order.id, todayPH())).status).toBe(401);
    expect((await setDate(customer, order.id, todayPH())).status).toBe(403);
    expect((await setDate(await createUser({ role: "farmer" }), order.id, todayPH())).status).toBe(403);
    expect((await setDate(await createUser({ role: "manager" }), order.id, todayPH())).status).toBe(403);
    expect(await saved(order.id)).toBeNull();
  });
});
