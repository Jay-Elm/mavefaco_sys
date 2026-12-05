import { prisma } from "@/lib/prisma";
import { getActiveAuthUser } from "@/lib/getActiveAuthUser";
import { authorize } from "@/lib/authorize";
import { ROLES } from "@/lib/roles";
import { NextRequest, NextResponse } from "next/server";
import { paymentAfterCancel, refundClock, shipBlockedReason } from "@/lib/payment";
import { notifyCustomer, orderNoteSchema, type OrderEvent } from "@/lib/orderUpdates";
import { handsOver, nextOrderStatuses } from "@/lib/orderStatus";

const VALID_STATUSES = ["pending", "confirmed", "shipped", "delivered", "cancelled"];

class StaleStatusError extends Error {}

/** PATCH /api/farmer/orders/[id] — farmer updates status on their own orders */
export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getActiveAuthUser(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!authorize(user, [ROLES.FARMER]))
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const { id } = await context.params;
    const orderId = Number(id);
    if (isNaN(orderId))
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: { include: { product: true } } },
    });
    if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });

    const belongsToFarmer = order.items.some((item) => item.product.farmerId === user.id);
    if (!belongsToFarmer)
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const body = await req.json();
    const { status } = body;
    // An optional note for the customer, sent with the automatic update message.
    const note = orderNoteSchema.safeParse(body.note ?? undefined);
    if (!note.success) return NextResponse.json({ error: note.error.issues[0].message }, { status: 400 });
    if (!VALID_STATUSES.includes(status))
      return NextResponse.json(
        { error: `Status must be one of: ${VALID_STATUSES.join(", ")}` },
        { status: 400 },
      );

    // Forward-only, matching the actions the farmer Orders page offers (a
    // pickup order may go straight from confirmed to picked up). Without this,
    // re-cancelling an order restocked it a second time.
    if (!(nextOrderStatuses(order.status, order.deliveryMethod) as string[]).includes(status))
      return NextResponse.json(
        { error: `Cannot move order from "${order.status}" to "${status}"` },
        { status: 400 },
      );

    const blocked = handsOver(status) && shipBlockedReason(order.paymentMethod, order.paymentStatus);
    if (blocked) return NextResponse.json({ error: blocked }, { status: 400 });

    const updated = await prisma.$transaction(async (tx) => {
      // Conditional on the status we validated against, so two concurrent
      // requests can't both apply (and both restock).
      const paymentStatus = status === "cancelled" ? paymentAfterCancel(order.paymentMethod, order.paymentStatus) : order.paymentStatus;
      const { count } = await tx.order.updateMany({
        where: { id: orderId, status: order.status, paymentStatus: order.paymentStatus },
        data: { status, paymentStatus, ...refundClock(order.paymentStatus, paymentStatus) },
      });
      if (count === 0) throw new StaleStatusError();

      if (status === "cancelled") {
        const items = await tx.orderItem.findMany({ where: { orderId } });
        for (const item of items) {
          await tx.product.update({
            where: { id: item.productId },
            data: { stock: { increment: item.quantity } },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          action: status === "cancelled" ? "CANCEL_ORDER" : "UPDATE_ORDER_STATUS",
          entityType: "ORDER",
          entityId: orderId,
          userId: user.id,
        },
      });

      await notifyCustomer(tx, orderId, status as OrderEvent, { byStaff: false, note: note.data });

      return { id: orderId, status };
    });

    return NextResponse.json(updated);
  } catch (err) {
    if (err instanceof StaleStatusError)
      return NextResponse.json({ error: "Order status changed, please refresh" }, { status: 409 });
    return NextResponse.json({ error: "Failed to update order" }, { status: 500 });
  }
}
