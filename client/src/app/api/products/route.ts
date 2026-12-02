import { prisma } from "@/lib/prisma";
import { getActiveAuthUser } from "@/lib/getActiveAuthUser";
import { authorize } from "@/lib/authorize";
import { ROLES } from "@/lib/roles";
import { cropLinkData } from "@/lib/cropLink";
import { NextRequest, NextResponse } from "next/server";
import { productCreateSchema } from "@/validators/product";
import { minOrderError, stockError } from "@/lib/units";

export async function POST(req: NextRequest) {
  try {
    const actor = await getActiveAuthUser(req);
    if (!actor) return NextResponse.json({ error: "No token provided" }, { status: 401 });

    if (!authorize(actor, [ROLES.FARMER, ROLES.MANAGER, ROLES.ADMIN]))
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    if (actor.role === ROLES.FARMER) {
      const dbUser = await prisma.user.findUnique({ where: { id: actor.id }, select: { verified: true } });
      if (!dbUser?.verified)
        return NextResponse.json({ error: "Your account must be verified before listing products. Please submit your ID for verification." }, { status: 403 });
    }

    const parsed = productCreateSchema.safeParse(await req.json());
    if (!parsed.success)
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    const { name, description, price, stock, unit, categoryId, imageUrl, cropTypeId, notACrop, seasonal, storageNote, minOrder } = parsed.data;
    const badStock = stockError(stock, unit) ?? minOrderError(minOrder, unit);
    if (badStock) return NextResponse.json({ error: badStock }, { status: 400 });
    const link = await cropLinkData(cropTypeId, notACrop);
    if ("error" in link) return NextResponse.json({ error: link.error }, { status: 400 });

    const product = await prisma.product.create({
      data: {
        name,
        description,
        price,
        stock,
        unit,
        categoryId,
        ...link.data,
        imageUrl: imageUrl || null,
        seasonal: seasonal ?? false,
        storageNote: storageNote ?? null,
        minOrder: minOrder ?? null,
        farmerId: actor.id,
        approved: false,
      },
    });

    await prisma.auditLog.create({
      data: {
        action: "CREATE_PRODUCT",
        entityType: "PRODUCT",
        entityId: product.id,
        userId: actor.id,
      },
    });

    return NextResponse.json(
      {
        message: "Product created successfully",
        product: { ...product, price: Number(product.price) },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error(error);

    return NextResponse.json(
      { error: "Failed to create product" },
      { status: 500 },
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);

    const categoryId = searchParams.get("categoryId");
    const farmerId = searchParams.get("farmerId");

    // Unapproved (pending/rejected) listings are only for the farmer who
    // owns them and staff — the farmer portal lists its own via ?farmerId.
    let includeUnapproved = false;
    if (farmerId) {
      const actor = await getActiveAuthUser(req);
      includeUnapproved =
        !!actor && (actor.id === Number(farmerId) || authorize(actor, [ROLES.ADMIN, ROLES.MANAGER]));
    }

    const products = await prisma.product.findMany({
      where: {
        archivedAt: null,
        ...(categoryId && { categoryId: Number(categoryId) }),
        ...(farmerId && { farmerId: Number(farmerId) }),
        ...(!includeUnapproved && { approved: true }),
      },
      include: {
        category: true,
        cropType: { select: { id: true, name: true } },
        // Public: never the farmer's email.
        farmer: { select: { id: true, name: true } },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return NextResponse.json(products.map((p) => ({ ...p, price: Number(p.price) })));
  } catch (error) {
    console.error(error);

    return NextResponse.json(
      { error: "Failed to fetch products" },
      { status: 500 },
    );
  }
}
