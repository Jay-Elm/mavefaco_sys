import { prisma } from "@/lib/prisma";
import { withComingSoon } from "@/lib/comingSoon";
import { toDateString } from "@/lib/planting";
import type { Prisma } from "../../generated/prisma";

/** All Products shows this many listings at a time ("Load more" for the next). */
export const STORE_PAGE_SIZE = 24;

export interface StoreFilters {
  categoryId: number | null;
  /** One farmer's listings (their page under /sellers). */
  farmerId: number | null;
  search: string | null;
  minPrice: number | null;
  maxPrice: number | null;
}

const num = (v: string | null | undefined) => {
  if (v === null || v === undefined || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** The All Products (or a farmer's page) filters from the address bar or the Load more request. */
export function parseStoreFilters(get: (key: string) => string | null | undefined): StoreFilters {
  const categoryId = num(get("categoryId"));
  const farmerId = num(get("farmerId"));
  const search = get("search")?.trim() || null;
  return {
    categoryId: categoryId !== null && Number.isInteger(categoryId) ? categoryId : null,
    farmerId: farmerId !== null && Number.isInteger(farmerId) ? farmerId : null,
    search: search ? search.slice(0, 100) : null,
    minPrice: num(get("minPrice")),
    maxPrice: num(get("maxPrice")),
  };
}

function storeWhere(f: StoreFilters): Prisma.ProductWhereInput {
  return {
    approved: true,
    archivedAt: null,
    ...(f.categoryId !== null && { categoryId: f.categoryId }),
    ...(f.farmerId !== null && { farmerId: f.farmerId }),
    ...(f.search && { name: { contains: f.search, mode: "insensitive" } }),
    ...((f.minPrice !== null || f.maxPrice !== null) && {
      price: {
        ...(f.minPrice !== null && { gte: f.minPrice }),
        ...(f.maxPrice !== null && { lte: f.maxPrice }),
      },
    }),
  };
}

/**
 * One page of the storefront, newest first, and how many match in all.
 * Only what a product card shows goes out: the farmer's id and name, never
 * their email.
 */
export async function storeProductsPage(f: StoreFilters, skip: number) {
  const where = storeWhere(f);
  const [rows, total] = await Promise.all([
    prisma.product.findMany({
      where,
      include: {
        category: { select: { id: true, name: true } },
        farmer: { select: { id: true, name: true } },
      },
      // id breaks ties, so pages never repeat or skip a listing.
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: Math.max(0, Math.floor(skip)),
      take: STORE_PAGE_SIZE,
    }),
    prisma.product.count({ where }),
  ]);
  const products = await withComingSoon(
    rows.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      price: Number(p.price),
      stock: p.stock,
      unit: p.unit,
      imageUrl: p.imageUrl,
      harvestedOn: p.harvestedOn ? toDateString(p.harvestedOn) : null,
      category: p.category,
      farmer: p.farmer,
    })),
  );
  return { products, total };
}
