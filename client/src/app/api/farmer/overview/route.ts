import { prisma } from "@/lib/prisma";
import { getActiveAuthUser } from "@/lib/getActiveAuthUser";
import { authorize } from "@/lib/authorize";
import { ROLES } from "@/lib/roles";
import { NextRequest, NextResponse } from "next/server";
import { parsePeriod, phDayKey, phMonthKey } from "@/lib/period";
import { addDays, attention, fromDateString, toDateString, todayPH } from "@/lib/planting";
import { withIncome } from "@/lib/incomeQuery";
import { expectedIncomeTotal } from "@/lib/income";
import { unreadVisibleMessages } from "@/lib/unreadMessages";
import { LOW_STOCK_THRESHOLD } from "@/lib/stock";

/** Orders still moving: the farmer may have something to do on them. */
const ACTIVE = ["pending", "confirmed", "shipped"];
const PROBLEMS = ["pest_disease", "weather_impact", "damage"];
/** How far ahead "next harvests" looks. */
const HARVEST_DAYS_AHEAD = 14;

/** The month before a "YYYY-MM" key. */
function previousMonth(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/**
 * GET /api/farmer/overview — everything the farmer's Overview page shows,
 * counted here so the page doesn't load every product, order and planting:
 * what needs the farmer's attention, this month's and today's sales and
 * profit, active orders, upcoming harvests, recent problems on their own
 * crops and their listings' state. Only the farmer's own records.
 */
export async function GET(req: NextRequest) {
  const user = await getActiveAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!authorize(user, [ROLES.FARMER])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const now = new Date();
    const today = todayPH(now);
    const monthKey = phMonthKey(now);
    const lastMonthKey = previousMonth(monthKey);
    const month = parsePeriod(monthKey)!;
    const lastMonth = parsePeriod(lastMonthKey)!;
    const mine = { product: { farmerId: user.id } };
    const myOrders = { items: { some: mine } };

    const [
      soldItems, activeOrders, newOrders, paymentsToCheck, readyToHandOver, refundsOwed,
      unreadMessages, unreadNotices, products, plantings, problems, expenses, me,
    ] = await Promise.all([
      // This month's and last month's lines, for sales and the best seller.
      prisma.orderItem.findMany({
        where: { ...mine, order: { createdAt: { gte: lastMonth.from, lt: month.to } } },
        select: {
          quantity: true,
          price: true,
          product: { select: { id: true, name: true, unit: true } },
          order: { select: { id: true, status: true, createdAt: true } },
        },
      }),
      prisma.order.findMany({
        where: { ...myOrders, status: { in: ACTIVE } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 5,
        select: {
          id: true, status: true, createdAt: true, deliveryMethod: true, paymentMethod: true, paymentStatus: true, expectedOn: true,
          customer: { select: { name: true } },
          items: { where: mine, select: { quantity: true, price: true } },
        },
      }),
      prisma.order.count({ where: { ...myOrders, status: "pending" } }),
      // GCash payments the customer entered, waiting for "received" or "not received"
      prisma.order.count({ where: { ...myOrders, status: { in: ["pending", "confirmed"] }, paymentMethod: "gcash", paymentStatus: "submitted" } }),
      // Accepted and free to go: cash, or GCash already received
      prisma.order.count({
        where: { ...myOrders, status: "confirmed", OR: [{ paymentMethod: { not: "gcash" } }, { paymentStatus: "confirmed" }] },
      }),
      prisma.order.count({ where: { ...myOrders, paymentStatus: "refund_due" } }),
      unreadVisibleMessages(user.id),
      prisma.notice.count({ where: { recipientId: user.id, read: false } }),
      prisma.product.findMany({
        where: { farmerId: user.id, archivedAt: null },
        select: { approved: true, suspendedAt: true, stock: true },
      }),
      prisma.planting.findMany({
        where: { farmerId: user.id, status: "growing" },
        select: {
          id: true, farmerId: true, cropTypeId: true, productId: true, status: true, expectedYield: true, actualYield: true,
          harvestStart: true, harvestEnd: true,
          cropType: { select: { name: true } },
        },
        orderBy: [{ harvestStart: "asc" }, { id: "asc" }],
      }),
      prisma.cropLog.findMany({
        where: {
          type: { in: PROBLEMS },
          observedOn: { gte: fromDateString(addDays(today, -14)) },
          planting: { farmerId: user.id },
        },
        orderBy: [{ observedOn: "desc" }, { id: "desc" }],
        take: 3,
        select: { id: true, type: true, observedOn: true, plantingId: true, planting: { select: { cropType: { select: { name: true } } } } },
      }),
      prisma.plantingExpense.findMany({
        where: {
          planting: { farmerId: user.id },
          spentOn: { gte: fromDateString(phDayKey(month.from)), lt: fromDateString(phDayKey(month.to)) },
        },
        select: { amount: true },
      }),
      prisma.user.findUnique({
        where: { id: user.id },
        select: { verified: true, idSubmissions: { where: { status: "pending" }, select: { id: true }, take: 1 } },
      }),
    ]);

    // Sales by order (this farmer's share), counted by the day it was placed,
    // like Reports.
    const orderMap = new Map<number, { status: string; month: string; day: string; amount: number }>();
    for (const i of soldItems) {
      const o = orderMap.get(i.order.id) ?? {
        status: i.order.status, month: phMonthKey(i.order.createdAt), day: phDayKey(i.order.createdAt), amount: 0,
      };
      o.amount += Number(i.price) * i.quantity;
      orderMap.set(i.order.id, o);
    }
    const figures = (keep: (o: { month: string; day: string }) => boolean) => {
      const orders = [...orderMap.values()].filter(keep);
      const delivered = orders.filter((o) => o.status === "delivered");
      return {
        revenue: delivered.reduce((s, o) => s + o.amount, 0),
        transactions: delivered.length,
        ordersPlaced: orders.length,
      };
    };
    const thisMonth = figures((o) => o.month === monthKey);
    const monthExpenses = expenses.reduce((s, e) => s + Number(e.amount), 0);

    // Best seller this month, by delivered revenue.
    const bySale = new Map<number, { name: string; unit: string; quantity: number; revenue: number }>();
    for (const i of soldItems) {
      if (i.order.status !== "delivered" || phMonthKey(i.order.createdAt) !== monthKey) continue;
      const p = bySale.get(i.product.id) ?? { name: i.product.name, unit: i.product.unit, quantity: 0, revenue: 0 };
      p.quantity += i.quantity;
      p.revenue += Number(i.price) * i.quantity;
      bySale.set(i.product.id, p);
    }
    const topProduct = [...bySale.values()].sort((a, b) => b.revenue - a.revenue)[0] ?? null;

    const growing = plantings.map((p) => {
      const harvestStart = toDateString(p.harvestStart);
      const harvestEnd = toDateString(p.harvestEnd);
      return { ...p, harvestStart, harvestEnd, attention: attention(harvestStart, harvestEnd, today) };
    });
    const horizon = addDays(today, HARVEST_DAYS_AHEAD);
    const income = expectedIncomeTotal(await withIncome(plantings));

    const live = products.filter((p) => p.approved && !p.suspendedAt);
    const idState = me?.verified ? "verified" : me && me.idSubmissions.length > 0 ? "in_review" : "missing";

    return NextResponse.json({
      today,
      month: monthKey,
      attention: {
        newOrders,
        paymentsToCheck,
        readyToHandOver,
        refundsOwed,
        unreadMessages: unreadMessages + unreadNotices,
        harvestNow: growing.filter((p) => p.attention === "harvest-now").length,
        overdue: growing.filter((p) => p.attention === "overdue").length,
        outOfStock: live.filter((p) => p.stock === 0).length,
        lowStock: live.filter((p) => p.stock > 0 && p.stock <= LOW_STOCK_THRESHOLD).length,
        suspended: products.filter((p) => p.suspendedAt).length,
        pendingReview: products.filter((p) => !p.approved && !p.suspendedAt).length,
        id: idState,
      },
      sales: {
        thisMonth: { ...thisMonth, expenses: monthExpenses, profit: thisMonth.revenue - monthExpenses },
        lastMonth: figures((o) => o.month === lastMonthKey),
        today: figures((o) => o.day === today),
      },
      expectedIncome: income,
      activeOrders: activeOrders.map((o) => ({
        id: o.id,
        status: o.status,
        createdAt: o.createdAt,
        deliveryMethod: o.deliveryMethod,
        paymentMethod: o.paymentMethod,
        paymentStatus: o.paymentStatus,
        expectedOn: o.expectedOn ? toDateString(o.expectedOn) : null,
        customer: o.customer.name,
        amount: o.items.reduce((s, i) => s + Number(i.price) * i.quantity, 0),
      })),
      crops: {
        growing: growing.length,
        nextHarvests: growing
          .filter((p) => p.harvestStart <= horizon)
          .slice(0, 5)
          .map((p) => ({ id: p.id, crop: p.cropType.name, harvestStart: p.harvestStart, harvestEnd: p.harvestEnd, attention: p.attention })),
        problems: problems.map((l) => ({
          id: l.id, type: l.type, observedOn: toDateString(l.observedOn), plantingId: l.plantingId, crop: l.planting.cropType.name,
        })),
      },
      products: { live: live.length, total: products.length, topThisMonth: topProduct },
    });
  } catch {
    return NextResponse.json({ error: "Failed to load your overview" }, { status: 500 });
  }
}
