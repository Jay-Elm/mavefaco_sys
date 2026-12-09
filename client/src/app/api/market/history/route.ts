import { getActiveAuthUser } from "@/lib/getActiveAuthUser";
import { authorize } from "@/lib/authorize";
import { ROLES } from "@/lib/roles";
import { loadForecastHistory } from "@/lib/marketQuery";
import { NextRequest, NextResponse } from "next/server";

/**
 * GET /api/market/history?cropTypeId= — a crop's last five years of PSA
 * farmgate prices and production, in the areas its forecasts use, for the
 * forecast graph on the Market page. Staff and farmers.
 */
export async function GET(req: NextRequest) {
  const user = await getActiveAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!authorize(user, [ROLES.ADMIN, ROLES.MANAGER, ROLES.FARMER]))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const id = Number(req.nextUrl.searchParams.get("cropTypeId"));
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "cropTypeId is required" }, { status: 400 });
  const history = await loadForecastHistory(id);
  if (!history) return NextResponse.json({ error: "Crop not found" }, { status: 404 });
  return NextResponse.json(history);
}
