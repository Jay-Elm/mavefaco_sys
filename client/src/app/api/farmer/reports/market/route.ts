import { prisma } from "@/lib/prisma";
import { getActiveAuthUser } from "@/lib/getActiveAuthUser";
import { authorize } from "@/lib/authorize";
import { ROLES } from "@/lib/roles";
import { parsePeriod } from "@/lib/period";
import { expectedSupply, toDateString, todayPH, SUPPLY_WEEKS } from "@/lib/planting";
import { NextRequest, NextResponse } from "next/server";

/**
 * GET /api/farmer/reports/market?period=... — what the whole cooperative
 * sells and is about to harvest, for a farmer deciding what to plant and
 * list. Without names: no farmer, customer, listing or revenue figure.
 *   demand  quantity bought per crop (delivered orders, in the period)
 *   supply  expected harvests per crop per week from every farm's growing
 *           plantings (the staff Supply calendar, minus who grows what)
 */
export async function GET(req: NextRequest) {
  const user = await getActiveAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!authorize(user, [ROLES.FARMER])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const period = parsePeriod(new URL(req.url).searchParams.get("period"));
    const today = todayPH();

    const [items, plantings] = await Promise.all([
      prisma.orderItem.findMany({
        where: { order: { status: "delivered", ...(period && { createdAt: { gte: period.from, lt: period.to } }) } },
        select: {
          quantity: true,
          orderId: true,
          product: { select: { name: true, unit: true, category: { select: { name: true } }, cropType: { select: { name: true } } } },
        },
      }),
      prisma.planting.findMany({
        where: { status: "growing", farmer: { deletedAt: null } },
        select: {
          id: true,
          farmerId: true,
          cropType: { select: { id: true, name: true } },
          harvestStart: true,
          harvestEnd: true,
          expectedYield: true,
        },
      }),
    ]);

    // Grouped by crop (a listing's crop type, else its own name) and unit,
    // since kilos and pieces can't be added together.
    type DemandRow = { crop: string; category: string; unit: string; quantity: number; orders: Set<number> };
    const demandMap = new Map<string, DemandRow>();
    for (const i of items) {
      const crop = i.product.cropType?.name ?? i.product.name;
      const key = `${crop.toLowerCase()}|${i.product.unit}`;
      const row = demandMap.get(key) ?? { crop, category: i.product.category.name, unit: i.product.unit, quantity: 0, orders: new Set<number>() };
      row.quantity += i.quantity;
      row.orders.add(i.orderId);
      demandMap.set(key, row);
    }
    const demand = [...demandMap.values()]
      .map(({ orders, ...r }) => ({ ...r, quantity: Math.round(r.quantity * 100) / 100, orders: orders.size }))
      .sort((a, b) => b.orders - a.orders || b.quantity - a.quantity)
      .slice(0, 15);

    const rows = plantings
      .map((p) => ({
        id: p.id,
        // Only counted as "farms"; never sent.
        farmer: { id: p.farmerId, name: "" },
        cropType: p.cropType,
        harvestStart: toDateString(p.harvestStart),
        harvestEnd: toDateString(p.harvestEnd),
        expectedYield: p.expectedYield,
      }))
      .filter((p) => p.harvestEnd >= today);
    const supply = expectedSupply(rows, today, SUPPLY_WEEKS);

    return NextResponse.json({
      period: period?.key ?? null,
      demand,
      supply: {
        today,
        weeks: supply.weeks,
        // Which plantings (and so which farms) make up each crop stays out.
        crops: supply.crops.map(({ cropType, weekly, totalKg }) => ({ cropType, weekly, totalKg })),
        withoutYield: supply.withoutYield,
      },
    });
  } catch {
    return NextResponse.json({ error: "Failed to load the market report" }, { status: 500 });
  }
}
