import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getActiveAuthUser } from "@/lib/getActiveAuthUser";
import { authorize } from "@/lib/authorize";
import { ROLES } from "@/lib/roles";
import { notifyCustomer, orderNoteSchema } from "@/lib/orderUpdates";
import { addDays, fromDateString, todayPH } from "@/lib/planting";

/** How far ahead a farmer can promise an order. */
const EXPECTED_MAX_DAYS = 60;

class StaleStatusError extends Error {}

const bodySchema = z.object({
  // "YYYY-MM-DD" (Philippine calendar day), or null to remove it.
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date")
    .refine((d) => !Number.isNaN(fromDateString(d).getTime()) && fromDateString(d).toISOString().startsWith(d), "Choose a date")
    .nullable(),
  note: orderNoteSchema,
});

/**
 * PUT /api/farmer/orders/[id]/expected — the farmer sets (or removes) the
 * day they expect an order to be ready for pickup or delivered. Only while
 * the order is pending or accepted; the customer gets an order update.
 */
export async function PUT(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await getActiveAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!authorize(user, [ROLES.FARMER])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const orderId = Number((await context.params).id);
  if (!Number.isInteger(orderId)) return NextResponse.json({ error: "Invalid ID" }, { status: 400 });

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const { date, note } = parsed.data;

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { status: true, expectedOn: true, items: { take: 1, select: { product: { select: { farmerId: true } } } } },
  });
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  if (order.items[0]?.product.farmerId !== user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!["pending", "confirmed"].includes(order.status))
    return NextResponse.json({ error: "The date can only be set before the order is shipped" }, { status: 400 });

  if (date) {
    const today = todayPH();
    if (date < today) return NextResponse.json({ error: "Choose today or a later date" }, { status: 400 });
    if (date > addDays(today, EXPECTED_MAX_DAYS))
      return NextResponse.json({ error: `Choose a date within ${EXPECTED_MAX_DAYS} days` }, { status: 400 });
  }

  const current = order.expectedOn ? order.expectedOn.toISOString().slice(0, 10) : null;
  if (current === date) return NextResponse.json({ id: orderId, expectedOn: date });

  try {
    await prisma.$transaction(async (tx) => {
    // Still before shipping (the farmer may have shipped it meanwhile).
    const { count } = await tx.order.updateMany({
      where: { id: orderId, status: { in: ["pending", "confirmed"] } },
      data: { expectedOn: date ? fromDateString(date) : null },
    });
    if (count === 0) throw new StaleStatusError();
    await tx.auditLog.create({
      data: { action: "SET_ORDER_EXPECTED_DATE", entityType: "ORDER", entityId: orderId, userId: user.id },
    });
    await notifyCustomer(tx, orderId, date ? "expected" : "expected_cleared", { byStaff: false, note });
    });
  } catch (err) {
    if (err instanceof StaleStatusError)
      return NextResponse.json({ error: "Order status changed, please refresh" }, { status: 409 });
    return NextResponse.json({ error: "Failed to save the date" }, { status: 500 });
  }
  return NextResponse.json({ id: orderId, expectedOn: date });
}
