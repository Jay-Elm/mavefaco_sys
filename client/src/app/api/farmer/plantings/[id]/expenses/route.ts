import { prisma } from "@/lib/prisma";
import { getActiveAuthUser } from "@/lib/getActiveAuthUser";
import { fromDateString } from "@/lib/planting";
import { NextRequest, NextResponse } from "next/server";
import { plantingExpenseCreateSchema } from "@/validators/crop";

/**
 * POST /api/farmer/plantings/[id]/expenses — record money spent on one of
 * the farmer's own plantings (seeds, fertilizer, labor...). Reports subtract
 * these from the crop's sales to show profit.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getActiveAuthUser(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (actor.role !== "farmer") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const plantingId = Number((await params).id);
  if (!Number.isInteger(plantingId)) return NextResponse.json({ error: "Invalid ID" }, { status: 400 });

  try {
    const planting = await prisma.planting.findFirst({ where: { id: plantingId, farmerId: actor.id }, select: { id: true } });
    if (!planting) return NextResponse.json({ error: "Not found" }, { status: 404 });

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    const parsed = plantingExpenseCreateSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    const { spentOn, note, ...rest } = parsed.data;

    const expense = await prisma.plantingExpense.create({
      data: { ...rest, note: note || null, spentOn: fromDateString(spentOn), plantingId },
    });
    return NextResponse.json({ ...expense, amount: Number(expense.amount), spentOn }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Failed to add the expense" }, { status: 500 });
  }
}
