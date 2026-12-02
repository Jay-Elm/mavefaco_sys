import { NextRequest, NextResponse } from "next/server";
import { parseStoreFilters, storeProductsPage } from "@/lib/storeProducts";

/**
 * GET /api/products/browse?skip=24&categoryId=&search=&minPrice=&maxPrice=
 * The next page of All Products ("Load more"), with the same filters the
 * page was opened with. Public, like the page: approved, live listings only.
 */
export async function GET(req: NextRequest) {
  try {
    const sp = new URL(req.url).searchParams;
    const skip = Number(sp.get("skip") ?? 0);
    if (!Number.isInteger(skip) || skip < 0) return NextResponse.json({ error: "Invalid skip" }, { status: 400 });
    return NextResponse.json(await storeProductsPage(parseStoreFilters((k) => sp.get(k)), skip));
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to fetch products" }, { status: 500 });
  }
}
