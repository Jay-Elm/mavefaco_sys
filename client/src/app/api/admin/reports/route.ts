import { prisma } from "@/lib/prisma";
import { getActiveAuthUser } from "@/lib/getActiveAuthUser";
import { authorize } from "@/lib/authorize";
import { ROLES } from "@/lib/roles";
import { NextRequest, NextResponse } from "next/server";
import { parsePeriod, phDayKey, phMonthKey } from "@/lib/period";
import { fromDateString } from "@/lib/planting";

export async function GET(req: NextRequest) {
  try {
    const actor = await getActiveAuthUser(req);
    if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!authorize(actor, [ROLES.ADMIN, ROLES.MANAGER]))
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    // ?period=2026, ?period=2026-11 or ?period=2026-11-05 limits the order
    // figures to that year, month or day (Philippine time); without it, all time. Users and products
    // are always counted as they are now.
    const period = parsePeriod(new URL(req.url).searchParams.get("period"));
    const inPeriod = period ? { createdAt: { gte: period.from, lt: period.to } } : {};

    // Farmers' recorded expenses (calendar dates, so matched by day).
    const spentIn = period
      ? { spentOn: { gte: fromDateString(phDayKey(period.from)), lt: fromDateString(phDayKey(period.to)) } }
      : {};

    const [rawOrders, rawOrderItems, users, products, allOrderDates, expenseRows] = await Promise.all([
      prisma.order.findMany({
        where: inPeriod,
        select: { id: true, totalAmount: true, status: true, createdAt: true },
      }),
      prisma.orderItem.findMany({
        where: { order: inPeriod },
        select: {
          quantity: true,
          price: true,
          order: { select: { status: true } },
          product: {
            select: {
              id: true,
              name: true,
              farmerId: true,
              farmer: { select: { id: true, name: true, email: true } },
              category: { select: { name: true } },
            },
          },
        },
      }),
      // Deleted accounts don't count as users; any sales they made still
      // show up below through their order items, under "Deleted user".
      prisma.user.findMany({
        where: { deletedAt: null },
        select: { id: true, role: true, name: true, email: true },
      }),
      prisma.product.findMany({
        where: { archivedAt: null },
        select: { id: true, approved: true, farmerId: true },
      }),
      // For the period dropdown: every month that has orders.
      prisma.order.findMany({ select: { createdAt: true } }),
      // Totals per farmer only; the details stay the farmer's.
      prisma.plantingExpense.findMany({ where: spentIn, select: { amount: true, planting: { select: { farmerId: true } } } }),
    ]);
    const expensesByFarmer = new Map<number, number>();
    for (const e of expenseRows)
      expensesByFarmer.set(e.planting.farmerId, (expensesByFarmer.get(e.planting.farmerId) ?? 0) + Number(e.amount));
    const totalExpenses = [...expensesByFarmer.values()].reduce((s, n) => s + n, 0);

    // Convert money fields from Prisma's Decimal to plain numbers once, at
    // the source, so every aggregation below can use ordinary arithmetic.
    const orders = rawOrders.map((o) => ({ ...o, totalAmount: Number(o.totalAmount) }));
    const orderItems = rawOrderItems.map((i) => ({ ...i, price: Number(i.price) }));

    // Summary
    const deliveredRevenue = orders
      .filter((o) => o.status === "delivered")
      .reduce((s, o) => s + o.totalAmount, 0);

    // A transaction is a completed sale: a delivered order. Orders placed
    // counts every order, cancelled ones included.
    const summary = {
      totalRevenue: deliveredRevenue,
      totalTransactions: orders.filter((o) => o.status === "delivered").length,
      totalOrders: orders.length,
      // Profit = revenue minus the expenses farmers recorded on plantings.
      totalExpenses,
      profit: deliveredRevenue - totalExpenses,
      totalUsers: users.length,
      totalProducts: products.length,
      approvedProducts: products.filter((p) => p.approved).length,
    };

    // Orders by status
    const statusMap = new Map<string, number>();
    for (const o of orders) {
      statusMap.set(o.status, (statusMap.get(o.status) ?? 0) + 1);
    }
    const ordersByStatus = Array.from(statusMap.entries())
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count);

    // Sales by month, and by day when one month or one day is shown.
    // Bucketed by the date in the Philippines (UTC+8, no DST), not UTC: an
    // order placed before 8am on the 1st belongs to the new month.
    type Bucket = { orders: number; transactions: number; revenue: number };
    const bucket = (map: Map<string, Bucket>, key: string, o: (typeof orders)[number]) => {
      const entry = map.get(key) ?? { orders: 0, transactions: 0, revenue: 0 };
      entry.orders += 1;
      if (o.status === "delivered") {
        entry.transactions += 1;
        entry.revenue += o.totalAmount;
      }
      map.set(key, entry);
    };
    const monthMap = new Map<string, Bucket>();
    const dayMap = new Map<string, Bucket>();
    const daily = period !== null && period.key.length >= 7;
    for (const o of orders) {
      bucket(monthMap, phMonthKey(o.createdAt), o);
      if (daily) bucket(dayMap, phDayKey(o.createdAt), o);
    }
    const salesByMonth = Array.from(monthMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, data]) => ({ month, ...data }));
    const salesByDay = Array.from(dayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, data]) => ({ day, ...data }));

    // Users by role
    const roleMap = new Map<string, number>();
    for (const u of users) {
      roleMap.set(u.role, (roleMap.get(u.role) ?? 0) + 1);
    }
    const usersByRole = Array.from(roleMap.entries())
      .map(([role, count]) => ({ role, count }))
      .sort((a, b) => b.count - a.count);

    // Top products by units sold
    type ProdEntry = { name: string; category: string; farmer: string; unitsSold: number; revenue: number };
    const productMap = new Map<number, ProdEntry>();
    for (const item of orderItems) {
      const id = item.product.id;
      const entry = productMap.get(id) ?? {
        name: item.product.name,
        category: item.product.category.name,
        farmer: item.product.farmer.name,
        unitsSold: 0,
        revenue: 0,
      };
      // Only delivered orders are sales; pending ones may still be cancelled.
      if (item.order.status === "delivered") {
        entry.unitsSold += item.quantity;
        entry.revenue += item.price * item.quantity;
      }
      productMap.set(id, entry);
    }
    const topProducts = Array.from(productMap.values())
      .sort((a, b) => b.unitsSold - a.unitsSold)
      .slice(0, 10);

    // Sales by category
    type CatEntry = { unitsSold: number; revenue: number };
    const catMap = new Map<string, CatEntry>();
    for (const item of orderItems) {
      const cat = item.product.category.name;
      const entry = catMap.get(cat) ?? { unitsSold: 0, revenue: 0 };
      // Only delivered orders are sales; pending ones may still be cancelled.
      if (item.order.status === "delivered") {
        entry.unitsSold += item.quantity;
        entry.revenue += item.price * item.quantity;
      }
      catMap.set(cat, entry);
    }
    const salesByCategory = Array.from(catMap.entries())
      .map(([category, data]) => ({ category, ...data }))
      .sort((a, b) => b.revenue - a.revenue);

    // Farmer performance
    type FarmerEntry = { id: number; name: string; email: string; unitsSold: number; revenue: number };
    const farmerProductCounts = new Map<number, number>();
    for (const p of products) {
      farmerProductCounts.set(p.farmerId, (farmerProductCounts.get(p.farmerId) ?? 0) + 1);
    }
    const farmerMap = new Map<number, FarmerEntry>();
    for (const item of orderItems) {
      const { id, name, email } = item.product.farmer;
      const entry = farmerMap.get(id) ?? { id, name, email, unitsSold: 0, revenue: 0 };
      // Only delivered orders are sales; pending ones may still be cancelled.
      if (item.order.status === "delivered") {
        entry.unitsSold += item.quantity;
        entry.revenue += item.price * item.quantity;
      }
      farmerMap.set(id, entry);
    }
    for (const u of users.filter((u) => u.role === "farmer")) {
      if (!farmerMap.has(u.id)) {
        farmerMap.set(u.id, { id: u.id, name: u.name, email: u.email, unitsSold: 0, revenue: 0 });
      }
    }
    const farmerPerformance = Array.from(farmerMap.values())
      .map((f) => {
        const expenses = expensesByFarmer.get(f.id) ?? 0;
        return { ...f, productCount: farmerProductCounts.get(f.id) ?? 0, expenses, profit: f.revenue - expenses };
      })
      .sort((a, b) => b.revenue - a.revenue);

    const orderMonths = [...new Set(allOrderDates.map((o) => phMonthKey(o.createdAt)))].sort().reverse();

    return NextResponse.json({
      period: period?.key ?? null,
      orderMonths,
      summary,
      ordersByStatus,
      salesByMonth,
      salesByDay,
      usersByRole,
      topProducts,
      salesByCategory,
      farmerPerformance,
    });
  } catch {
    return NextResponse.json({ error: "Failed to generate reports" }, { status: 500 });
  }
}
