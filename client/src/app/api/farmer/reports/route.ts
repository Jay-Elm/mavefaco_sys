import { prisma } from "@/lib/prisma";
import { getActiveAuthUser } from "@/lib/getActiveAuthUser";
import { authorize } from "@/lib/authorize";
import { ROLES } from "@/lib/roles";
import { NextRequest, NextResponse } from "next/server";
import { parsePeriod, phDayKey, phMonthKey } from "@/lib/period";
import { fromDateString } from "@/lib/planting";

/**
 * GET /api/farmer/reports?period=2026 | 2026-11 | 2026-11-05 — the signed-in
 * farmer's own sales report: revenue, transactions (delivered orders) and
 * orders placed, by month or by day, per product, and every line sold;
 * and profit: sales per crop minus the expenses recorded on its plantings.
 * Only the farmer's own items are counted; other farmers' sales never
 * appear. Without a period, all time.
 */
export async function GET(req: NextRequest) {
  const user = await getActiveAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!authorize(user, [ROLES.FARMER])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const period = parsePeriod(new URL(req.url).searchParams.get("period"));
    const inPeriod = period ? { createdAt: { gte: period.from, lt: period.to } } : {};
    const mine = { product: { farmerId: user.id } };

    // Expenses are calendar dates, so the period is matched by day.
    const spentIn = period
      ? { spentOn: { gte: fromDateString(phDayKey(period.from)), lt: fromDateString(phDayKey(period.to)) } }
      : {};

    const [rawItems, products, allOrderDates, rawExpenses] = await Promise.all([
      prisma.orderItem.findMany({
        where: { ...mine, order: inPeriod },
        select: {
          quantity: true,
          price: true,
          product: {
            select: { id: true, name: true, unit: true, category: { select: { name: true } }, cropType: { select: { id: true, name: true } } },
          },
          order: {
            select: {
              id: true,
              status: true,
              createdAt: true,
              paymentMethod: true,
              deliveryMethod: true,
              customer: { select: { name: true } },
            },
          },
        },
        orderBy: { order: { createdAt: "desc" } },
      }),
      // Listings still on sale, so one with no sales yet shows with zeros.
      prisma.product.findMany({
        where: { farmerId: user.id, archivedAt: null },
        select: { id: true, name: true, unit: true, category: { select: { name: true } } },
      }),
      prisma.order.findMany({ where: { items: { some: mine } }, select: { createdAt: true } }),
      prisma.plantingExpense.findMany({
        where: { planting: { farmerId: user.id }, ...spentIn },
        select: { category: true, amount: true, planting: { select: { cropType: { select: { id: true, name: true } } } } },
      }),
    ]);
    const items = rawItems.map((i) => ({ ...i, price: Number(i.price) }));

    // One row per order: this farmer's share of it (a cart is per farmer,
    // so that is normally the whole order).
    type OrderRow = { id: number; status: string; createdAt: Date; amount: number };
    const orderMap = new Map<number, OrderRow>();
    for (const i of items) {
      const o = orderMap.get(i.order.id) ?? { id: i.order.id, status: i.order.status, createdAt: i.order.createdAt, amount: 0 };
      o.amount += i.price * i.quantity;
      orderMap.set(o.id, o);
    }
    const orders = [...orderMap.values()];
    const delivered = orders.filter((o) => o.status === "delivered");

    const revenue = delivered.reduce((s, o) => s + o.amount, 0);
    const expenses = rawExpenses.map((e) => ({ ...e, amount: Number(e.amount) }));
    const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
    const summary = {
      revenue,
      transactions: delivered.length,
      ordersPlaced: orders.length,
      expenses: totalExpenses,
      profit: revenue - totalExpenses,
    };

    // Profit per crop: delivered sales of listings tied to the crop, minus
    // the expenses on plantings of it. Listings not tied to a crop are
    // grouped on their own; they have sales but no expenses.
    type CropRow = { crop: string; sales: number; expenses: number; profit: number };
    const cropMap = new Map<string, CropRow>();
    const cropRow = (key: string, crop: string) => {
      const row = cropMap.get(key) ?? { crop, sales: 0, expenses: 0, profit: 0 };
      cropMap.set(key, row);
      return row;
    };
    for (const i of items)
      if (i.order.status === "delivered") {
        const ct = i.product.cropType;
        cropRow(ct ? `c${ct.id}` : "none", ct ? ct.name : "Listings not tied to a crop").sales += i.price * i.quantity;
      }
    for (const e of expenses) cropRow(`c${e.planting.cropType.id}`, e.planting.cropType.name).expenses += e.amount;
    const profitByCrop = [...cropMap.values()]
      .map((c) => ({ ...c, profit: c.sales - c.expenses }))
      .sort((a, b) => b.profit - a.profit || a.crop.localeCompare(b.crop));
    const catMap = new Map<string, number>();
    for (const e of expenses) catMap.set(e.category, (catMap.get(e.category) ?? 0) + e.amount);
    const expensesByCategory = [...catMap.entries()].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);

    // Orders by status: the farmer's own order record.
    const statusMap = new Map<string, number>();
    for (const o of orders) statusMap.set(o.status, (statusMap.get(o.status) ?? 0) + 1);
    const ordersByStatus = [...statusMap.entries()].map(([status, count]) => ({ status, count })).sort((a, b) => b.count - a.count);

    // By month always; by day when a month or a day is shown.
    type Bucket = { orders: number; transactions: number; revenue: number };
    const add = (map: Map<string, Bucket>, key: string, o: OrderRow) => {
      const b = map.get(key) ?? { orders: 0, transactions: 0, revenue: 0 };
      b.orders += 1;
      if (o.status === "delivered") {
        b.transactions += 1;
        b.revenue += o.amount;
      }
      map.set(key, b);
    };
    const months = new Map<string, Bucket>();
    const days = new Map<string, Bucket>();
    const daily = period !== null && period.key.length >= 7;
    for (const o of orders) {
      add(months, phMonthKey(o.createdAt), o);
      if (daily) add(days, phDayKey(o.createdAt), o);
    }
    const sorted = (map: Map<string, Bucket>) => [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
    const salesByMonth = sorted(months).map(([month, b]) => ({ month, ...b }));
    const salesByDay = sorted(days).map(([day, b]) => ({ day, ...b }));

    // Per product: what sold (delivered orders only, like revenue).
    type ProductRow = { id: number; name: string; unit: string; category: string; unitsSold: number; revenue: number; transactions: number };
    const productMap = new Map<number, ProductRow>();
    for (const p of products)
      productMap.set(p.id, { id: p.id, name: p.name, unit: p.unit, category: p.category.name, unitsSold: 0, revenue: 0, transactions: 0 });
    for (const i of items) {
      const p = productMap.get(i.product.id) ?? {
        id: i.product.id, name: i.product.name, unit: i.product.unit, category: i.product.category.name, unitsSold: 0, revenue: 0, transactions: 0,
      };
      if (i.order.status === "delivered") {
        p.unitsSold += i.quantity;
        p.revenue += i.price * i.quantity;
        p.transactions += 1;
      }
      productMap.set(p.id, p);
    }
    const productSales = [...productMap.values()].sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name));

    // Every line, newest first: the record of product sales.
    const lines = items.map((i) => ({
      orderId: i.order.id,
      placedAt: i.order.createdAt,
      customer: i.order.customer.name,
      product: i.product.name,
      quantity: i.quantity,
      unit: i.product.unit,
      unitPrice: i.price,
      lineTotal: i.price * i.quantity,
      status: i.order.status,
      paymentMethod: i.order.paymentMethod,
      deliveryMethod: i.order.deliveryMethod,
    }));

    const orderMonths = [...new Set(allOrderDates.map((o) => phMonthKey(o.createdAt)))].sort().reverse();

    return NextResponse.json({
      period: period?.key ?? null,
      orderMonths,
      summary,
      ordersByStatus,
      salesByMonth,
      salesByDay,
      productSales,
      lines,
      profitByCrop,
      expensesByCategory,
    });
  } catch {
    return NextResponse.json({ error: "Failed to build your report" }, { status: 500 });
  }
}
