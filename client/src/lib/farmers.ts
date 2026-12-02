import { prisma } from "@/lib/prisma";
import type { Prisma } from "../../generated/prisma";

/** What a farmer's public card and page show (never their email or phone). */
export interface PublicFarmer {
  id: number;
  name: string;
  verified: boolean;
  createdAt: Date;
  farmLocation: string | null;
  farmAbout: string | null;
  /** Crops they list or are growing now, by name, A to Z. */
  crops: string[];
  productCount: number;
}

// Live listings customers can see.
const LIVE = { approved: true, archivedAt: null } as const;

const SELECT = {
  id: true,
  name: true,
  verified: true,
  createdAt: true,
  farmLocation: true,
  farmAbout: true,
  products: { where: LIVE, select: { name: true, cropType: { select: { name: true } } } },
  plantings: { where: { status: "growing" }, select: { cropType: { select: { name: true } } } },
} satisfies Prisma.UserSelect;

type Row = Prisma.UserGetPayload<{ select: typeof SELECT }>;

function toPublic(f: Row): PublicFarmer {
  const crops = new Set<string>();
  for (const p of f.products) if (p.cropType) crops.add(p.cropType.name);
  for (const p of f.plantings) crops.add(p.cropType.name);
  const { products, plantings: _plantings, ...rest } = f;
  void _plantings;
  return { ...rest, crops: [...crops].sort((a, b) => a.localeCompare(b)), productCount: products.length };
}

/** Farmers customers can see: accounts not deleted (as the farmer page always did). */
const VISIBLE: Prisma.UserWhereInput = { role: "farmer", deletedAt: null };

/**
 * The Farmers page: every visible farmer, optionally only those whose name,
 * farm location, listings or crops match the search. Verified farmers and
 * those with more listings come first.
 */
export async function farmerDirectory(search: string | null): Promise<PublicFarmer[]> {
  const q = search?.trim().slice(0, 100) || null;
  const contains = (s: string) => ({ contains: s, mode: "insensitive" as const });
  const rows = await prisma.user.findMany({
    where: {
      ...VISIBLE,
      ...(q && {
        OR: [
          { name: contains(q) },
          { farmLocation: contains(q) },
          { products: { some: { ...LIVE, OR: [{ name: contains(q) }, { cropType: { name: contains(q) } }] } } },
          { plantings: { some: { status: "growing", cropType: { name: contains(q) } } } },
        ],
      }),
    },
    select: SELECT,
  });
  return rows
    .map(toPublic)
    .sort((a, b) => Number(b.verified) - Number(a.verified) || b.productCount - a.productCount || a.name.localeCompare(b.name));
}

/** One farmer's public profile, or null when they can't be shown. */
export async function publicFarmer(id: number): Promise<PublicFarmer | null> {
  const row = await prisma.user.findFirst({ where: { id, ...VISIBLE }, select: SELECT });
  return row ? toPublic(row) : null;
}

export const memberSince = (d: Date) =>
  new Intl.DateTimeFormat("en-PH", { year: "numeric", month: "long", timeZone: "Asia/Manila" }).format(d);
