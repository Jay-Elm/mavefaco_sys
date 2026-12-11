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

    const [userCount, approvedProductCount, pendingProductCount, suspendedProductCount, transactionCount, revenueAgg, recentOrders] =
      await Promise.all([
        prisma.user.count({ where: { deletedAt: null } }),
        prisma.product.count({ where: { approved: true, archivedAt: null } }),
        // Pending = waiting for review. A suspended listing is unapproved too,
        // but it waits on its farmer, not on staff, so it's counted apart.
        prisma.product.count({ where: { approved: false, archivedAt: null, suspendedAt: null } }),
        prisma.product.count({ where: { archivedAt: null, suspendedAt: { not: null } } }),
        // Transactions = completed sales (delivered orders), like revenue.
        prisma.order.count({ where: { status: "delivered" } }),
        prisma.order.aggregate({ _sum: { totalAmount: true }, where: { status: 'delivered' } }),
        prisma.order.findMany({
          take: 5,
          orderBy: { createdAt: "desc" },
          // Delivery spot and GCash details are for the order's farmer only.
          omit: { deliveryLat: true, deliveryLng: true, deliveryAddress: true, gcashReference: true, gcashReceiptPath: true, payerNumber: true },
          include: { customer: { select: { name: true, email: true } } },
        }),
      ]);

    return NextResponse.json({
      userCount,
      approvedProductCount,
      pendingProductCount,
      suspendedProductCount,
      transactionCount,
      totalRevenue: Number(revenueAgg._sum.totalAmount ?? 0),
      recentOrders: recentOrders.map((o) => ({ ...o, totalAmount: Number(o.totalAmount) })),
    });
  } catch {
    return NextResponse.json({ error: "Failed to fetch stats" }, { status: 500 });
  }
}
