import { prisma } from "@/lib/prisma";
import { getActiveAuthUser } from "@/lib/getActiveAuthUser";
import { NextRequest, NextResponse } from "next/server";
import { farmProfileSchema } from "@/validators/profile";
import { ROLES } from "@/lib/roles";

/**
 * PUT /api/users/me/farm — a farmer's public profile: where the farm is and
 * a short note about it, shown on the Farmers page and the farmer's own
 * page, and the least a delivery order must come to. An empty field clears it.
 */
export async function PUT(req: NextRequest) {
  const actor = await getActiveAuthUser(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (actor.role !== ROLES.FARMER)
    return NextResponse.json({ error: "Only farmers have a farm profile" }, { status: 403 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const parsed = farmProfileSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });

  const updated = await prisma.user.update({
    where: { id: actor.id },
    data: {
      farmLocation: parsed.data.location,
      farmAbout: parsed.data.about,
      ...(parsed.data.deliveryMinimum !== undefined && { deliveryMinimum: parsed.data.deliveryMinimum }),
    },
    select: { farmLocation: true, farmAbout: true, deliveryMinimum: true },
  });
  return NextResponse.json({ ...updated, deliveryMinimum: updated.deliveryMinimum === null ? null : Number(updated.deliveryMinimum) });
}
