import { prisma } from "@/lib/prisma";
import { getActiveAuthUser } from "@/lib/getActiveAuthUser";
import { NextRequest, NextResponse } from "next/server";

/** DELETE /api/farmer/plantings/[id]/expenses/[expenseId] — remove one of the farmer's own expenses. */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string; expenseId: string }> }) {
  const actor = await getActiveAuthUser(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (actor.role !== "farmer") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id, expenseId } = await params;
  const plantingId = Number(id);
  const expenseIdNum = Number(expenseId);
  if (!Number.isInteger(plantingId) || !Number.isInteger(expenseIdNum))
    return NextResponse.json({ error: "Invalid ID" }, { status: 400 });

  try {
    const { count } = await prisma.plantingExpense.deleteMany({
      where: { id: expenseIdNum, plantingId, planting: { farmerId: actor.id } },
    });
    if (count === 0) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Failed to delete the expense" }, { status: 500 });
  }
}
