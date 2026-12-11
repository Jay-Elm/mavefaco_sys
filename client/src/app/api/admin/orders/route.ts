import { prisma } from "@/lib/prisma";
import { getActiveAuthUser } from "@/lib/getActiveAuthUser";
import { authorize } from "@/lib/authorize";
import { ROLES } from "@/lib/roles";
import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  try {
    const user = await getActiveAuthUser(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!authorize(user, [ROLES.ADMIN, ROLES.MANAGER]))
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const orders = await prisma.order.findMany({
      orderBy: { createdAt: "desc" },
      // The delivery pin and address, and the customer's GCash number, are
      // for the order's farmer only; staff see the town and payment status.
      omit: { deliveryLat: true, deliveryLng: true, deliveryAddress: true, gcashReference: true, gcashReceiptPath: true, payerNumber: true },
      include: {
        customer: { select: { id: true, name: true, email: true } },
        items: {
          include: { product: { select: { id: true, name: true, unit: true, farmer: { select: { id: true, name: true, email: true } } } } },
        },
      },
    });

    return NextResponse.json(
      orders.map((o) => ({
        ...o,
        totalAmount: Number(o.totalAmount),
        // Every order goes to one farmer; staff need to know whom to follow
        // up with (e.g. a refund that hasn't been sent).
        farmer: o.items[0]?.product.farmer ?? null,
        items: o.items.map(({ product, ...i }) => ({
          ...i,
          product: { id: product.id, name: product.name, unit: product.unit },
          price: Number(i.price),
        })),
      })),
    );
  } catch {
    return NextResponse.json({ error: "Failed to fetch orders" }, { status: 500 });
  }
}
