import { prisma } from "@/lib/prisma";
import { getActiveAuthUser } from "@/lib/getActiveAuthUser";
import { authorize } from "@/lib/authorize";
import { ROLES } from "@/lib/roles";
import { parsePeriod } from "@/lib/period";
import { NextRequest, NextResponse } from "next/server";

/**
 * GET /api/admin/reports/purchases?period=2026 (or 2026-11, or 2026-11-05) — every item
 * customers bought in that year or month, one row per item, oldest first:
 * the cooperative's yearly purchase record, downloaded as a spreadsheet
 * from Reports. Nothing is moved or deleted; orders are kept for good.
 * Names only: no emails, phone numbers or delivery addresses.
 */
export async function GET(req: NextRequest) {
  try {
    const actor = await getActiveAuthUser(req);
    if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!authorize(actor, [ROLES.ADMIN, ROLES.MANAGER]))
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const period = parsePeriod(new URL(req.url).searchParams.get("period"));
    if (!period) return NextResponse.json({ error: "Choose a year, a month or a day" }, { status: 400 });

    const items = await prisma.orderItem.findMany({
      where: { order: { createdAt: { gte: period.from, lt: period.to } } },
      orderBy: [{ order: { createdAt: "asc" } }, { orderId: "asc" }, { id: "asc" }],
      select: {
        quantity: true,
        price: true,
        order: {
          select: {
            id: true,
            createdAt: true,
            status: true,
            paymentMethod: true,
            paymentStatus: true,
            deliveryMethod: true,
            deliveryTown: true,
            customer: { select: { name: true } },
          },
        },
        product: {
          select: { name: true, unit: true, category: { select: { name: true } }, farmer: { select: { name: true } } },
        },
      },
    });

    return NextResponse.json({
      period: period.key,
      rows: items.map((i) => ({
        orderId: i.order.id,
        placedAt: i.order.createdAt.toISOString(),
        customer: i.order.customer.name,
        farmer: i.product.farmer.name,
        product: i.product.name,
        category: i.product.category.name,
        quantity: i.quantity,
        unit: i.product.unit,
        unitPrice: Number(i.price),
        lineTotal: Math.round(Number(i.price) * i.quantity * 100) / 100,
        status: i.order.status,
        paymentMethod: i.order.paymentMethod,
        paymentStatus: i.order.paymentStatus,
        deliveryMethod: i.order.deliveryMethod,
        deliveryTown: i.order.deliveryTown,
      })),
    });
  } catch {
    return NextResponse.json({ error: "Failed to load purchases" }, { status: 500 });
  }
}
