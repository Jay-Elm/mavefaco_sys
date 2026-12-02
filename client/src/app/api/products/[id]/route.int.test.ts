import { describe, expect, it } from "vitest";
import { DELETE, GET, PATCH } from "./route";
import { PATCH as adminPATCH } from "@/app/api/admin/products/[id]/route";
import { POST as restoreRoute } from "@/app/api/admin/products/[id]/restore/route";
import { GET as adminList } from "@/app/api/admin/products/route";
import { GET as list } from "@/app/api/products/route";
import { prisma } from "@/lib/prisma";
import { createPlanting, createProduct, createUser, params, request, type SessionUser } from "@/test-utils/integration/helpers";
import { placedOrder } from "@/test-utils/integration/orders";

const get = (id: number, as?: SessionUser) => GET(request(`/api/products/${id}`, { as }), params({ id: String(id) }));
const patch = (id: number, as: SessionUser, body: unknown) =>
  PATCH(request(`/api/products/${id}`, { method: "PATCH", as, body }), params({ id: String(id) }));
const del = (id: number, as: SessionUser) =>
  DELETE(request(`/api/products/${id}`, { method: "DELETE", as }), params({ id: String(id) }));
const approveRoute = (id: number, as: SessionUser, approved: boolean, extra: Record<string, unknown> = {}) =>
  adminPATCH(request(`/api/admin/products/${id}`, { method: "PATCH", as, body: { approved, ...extra } }), params({ id: String(id) }));
const approval = async (id: number) => (await prisma.product.findUniqueOrThrow({ where: { id } })).approved;

describe("GET /api/products/[id]", () => {
  it("shows an approved product to anyone", async () => {
    const product = await createProduct((await createUser({ role: "farmer" })).id);
    expect((await get(product.id)).status).toBe(200);
  });

  it("hides an unapproved product from everyone but its farmer and staff", async () => {
    const farmer = await createUser({ role: "farmer" });
    const product = await createProduct(farmer.id, { approved: false });

    expect((await get(product.id)).status).toBe(404);
    expect((await get(product.id, await createUser())).status).toBe(404);
    expect((await get(product.id, await createUser({ role: "farmer" }))).status).toBe(404);

    expect((await get(product.id, farmer)).status).toBe(200);
    expect((await get(product.id, await createUser({ role: "manager" }))).status).toBe(200);
  });
});

describe("PATCH /api/products/[id]", () => {
  it("sends an approved product back for review when its farmer changes what customers see", async () => {
    const farmer = await createUser({ role: "farmer" });
    const product = await createProduct(farmer.id, { price: 50 });

    const res = await patch(product.id, farmer, { price: 55 });

    expect(res.status).toBe(200);
    expect((await res.json()).price).toBe(55);
    expect(await approval(product.id)).toBe(false);
  });

  it.each([
    ["a stock-only change", { stock: 3 }],
    ["re-saving unchanged values", { name: "Same", price: 50 }],
  ])("keeps approval for %s", async (_, body) => {
    const farmer = await createUser({ role: "farmer" });
    const product = await createProduct(farmer.id, { name: "Same", price: 50 });

    expect((await patch(product.id, farmer, body)).status).toBe(200);
    expect(await approval(product.id)).toBe(true);
  });

  it.each(["manager", "admin"] as const)("doesn't let a %s edit a listing (staff approve or suspend instead)", async (role) => {
    const product = await createProduct((await createUser({ role: "farmer" })).id, { name: "Original" });

    expect((await patch(product.id, await createUser({ role }), { name: "Renamed" })).status).toBe(403);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).name).toBe("Original");
  });

  it("forbids editing another farmer's product, and customers entirely", async () => {
    const product = await createProduct((await createUser({ role: "farmer" })).id, { name: "Original" });

    expect((await patch(product.id, await createUser({ role: "farmer" }), { name: "Hijacked" })).status).toBe(403);
    expect((await patch(product.id, await createUser(), { name: "Hijacked" })).status).toBe(403);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).name).toBe("Original");
  });
});

describe("DELETE /api/products/[id]", () => {
  it("lets a farmer delete their own product that has no history", async () => {
    const farmer = await createUser({ role: "farmer" });
    const product = await createProduct(farmer.id);

    expect((await del(product.id, farmer)).status).toBe(200);
    expect(await prisma.product.count()).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: "DELETE_PRODUCT", entityId: product.id } })).toBe(1);
  });

  it("forbids deleting another farmer's product", async () => {
    const product = await createProduct((await createUser({ role: "farmer" })).id);

    expect((await del(product.id, await createUser({ role: "farmer" }))).status).toBe(403);
    expect(await prisma.product.count()).toBe(1);
  });

  it.each(["pending", "confirmed", "shipped"])("refuses while an order is still %s", async (status) => {
    const { farmer, product } = await placedOrder({ status });

    expect((await del(product.id, farmer)).status).toBe(409);
    expect(await prisma.product.count()).toBe(1);
  });

  it.each(["delivered", "cancelled"])("archives instead of deleting once its orders are %s, keeping the history", async (status) => {
    const { farmer, order, product } = await placedOrder({ status });

    const res = await del(product.id, farmer);

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ archived: true });
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).archivedAt).not.toBeNull();
    expect(await prisma.orderItem.count({ where: { orderId: order.id, productId: product.id } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: "ARCHIVE_PRODUCT", entityId: product.id } })).toBe(1);
  });

  it("archives a product that only has reviews, keeping them", async () => {
    const { farmer, customer, product } = await placedOrder({ status: "delivered" });
    await prisma.orderItem.deleteMany(); // leave reviews as the only history
    await prisma.review.create({ data: { customerId: customer.id, productId: product.id, rating: 5 } });

    expect(await (await del(product.id, farmer)).json()).toMatchObject({ archived: true });
    expect(await prisma.review.count()).toBe(1);
  });

  it("deletes a product its plantings are linked to, keeping the plantings and their logs", async () => {
    const farmer = await createUser({ role: "farmer" });
    const product = await createProduct(farmer.id);
    const planting = await createPlanting(farmer.id, { productId: product.id });
    await prisma.cropLog.create({ data: { plantingId: planting.id, type: "note", note: "Planted", observedOn: new Date() } });

    expect(await (await del(product.id, farmer)).json()).toMatchObject({ archived: false });
    expect(await prisma.product.count({ where: { id: product.id } })).toBe(0);
    expect(await prisma.planting.findUniqueOrThrow({ where: { id: planting.id } })).toMatchObject({ productId: null });
    expect(await prisma.cropLog.count()).toBe(1);
  });

  it("makes an archived product disappear everywhere live, even for its farmer and staff", async () => {
    const { farmer, product } = await placedOrder({ status: "delivered" });
    const manager = await createUser({ role: "manager" });
    await del(product.id, farmer);

    expect((await get(product.id, farmer)).status).toBe(404);
    expect((await get(product.id, manager)).status).toBe(404);
    expect((await patch(product.id, farmer, { stock: 99 })).status).toBe(404);
    expect((await del(product.id, farmer)).status).toBe(404);
    expect((await approveRoute(product.id, manager, true)).status).toBe(404);

    expect(await (await list(request("/api/products"))).json()).toEqual([]);
    expect(await (await list(request(`/api/products?farmerId=${farmer.id}`, { as: farmer }))).json()).toEqual([]);
    expect(await (await adminList(request("/api/admin/products", { as: manager }))).json()).toEqual([]);
  });
});

describe("restoring an archived product", () => {
  const restore = (id: number, as: SessionUser) =>
    restoreRoute(request(`/api/admin/products/${id}/restore`, { method: "POST", as }), params({ id: String(id) }));
  const archivedList = async (as: SessionUser) =>
    (await adminList(request("/api/admin/products?archived=1", { as }))).json() as Promise<{ id: number }[]>;

  async function archivedProduct({ approved = true } = {}) {
    const ctx = await placedOrder({ status: "delivered" });
    if (!approved) await prisma.product.update({ where: { id: ctx.product.id }, data: { approved: false } });
    await del(ctx.product.id, ctx.farmer);
    return ctx;
  }

  it("lists archived products to staff, most recently archived first", async () => {
    const first = await archivedProduct();
    const second = await archivedProduct();
    const manager = await createUser({ role: "manager" });

    expect((await archivedList(manager)).map((p) => p.id)).toEqual([second.product.id, first.product.id]);
    expect((await adminList(request("/api/admin/products?archived=1", { as: first.farmer }))).status).toBe(403);
  });

  it("puts an approved product straight back in the shop, with an audit entry", async () => {
    const { product } = await archivedProduct();
    const manager = await createUser({ role: "manager" });

    const res = await restore(product.id, manager);

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: product.id, archivedAt: null, approved: true });
    expect((await get(product.id)).status).toBe(200);
    expect((await (await list(request("/api/products"))).json()).map((p: { id: number }) => p.id)).toEqual([product.id]);
    expect(await archivedList(manager)).toEqual([]);
    expect(await prisma.auditLog.count({ where: { action: "RESTORE_PRODUCT", entityId: product.id, userId: manager.id } })).toBe(1);
  });

  it("returns a product that was pending when archived to pending, not straight to the shop", async () => {
    const { farmer, product } = await archivedProduct({ approved: false });

    await restore(product.id, await createUser({ role: "admin" }));

    expect((await get(product.id)).status).toBe(404); // public: still unapproved
    expect((await get(product.id, farmer)).status).toBe(200); // back in the farmer's list
  });

  it("is staff-only", async () => {
    const { farmer, product } = await archivedProduct();

    expect((await restore(product.id, farmer)).status).toBe(403);
    expect((await restore(product.id, await createUser())).status).toBe(403);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).archivedAt).not.toBeNull();
  });

  it("404s for a product that isn't archived, and only logs one restore on a double-click", async () => {
    const live = await createProduct((await createUser({ role: "farmer" })).id);
    const { product } = await archivedProduct();
    const admin = await createUser({ role: "admin" });

    expect((await restore(live.id, admin)).status).toBe(404);
    expect((await restore(99999, admin)).status).toBe(404);

    const results = await Promise.all([restore(product.id, admin), restore(product.id, admin)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 404]);
    expect(await prisma.auditLog.count({ where: { action: "RESTORE_PRODUCT" } })).toBe(1);
  });
});

describe("admin product approval", () => {
  const approve = approveRoute;

  it("lets a manager approve a pending listing, with an audit trail", async () => {
    const manager = await createUser({ role: "manager" });
    const product = await createProduct((await createUser({ role: "farmer" })).id, { approved: false });

    expect((await approve(product.id, manager, true)).status).toBe(200);
    expect(await approval(product.id)).toBe(true);

    const actions = (await prisma.auditLog.findMany({ where: { entityId: product.id }, orderBy: { id: "asc" } })).map((l) => l.action);
    expect(actions).toEqual(["APPROVE_PRODUCT"]);
  });

  it("has no revoke and no staff edits: only approved: true is accepted", async () => {
    const manager = await createUser({ role: "manager" });
    const product = await createProduct((await createUser({ role: "farmer" })).id, { name: "Original" });

    expect((await approve(product.id, manager, false)).status).toBe(400);
    expect((await approve(product.id, manager, true, { name: "Renamed" })).status).toBe(200);
    const after = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(after).toMatchObject({ approved: true, name: "Original" });
  });

  it("doesn't let a farmer approve their own product", async () => {
    const farmer = await createUser({ role: "farmer" });
    const product = await createProduct(farmer.id, { approved: false });

    expect((await approve(product.id, farmer, true)).status).toBe(403);
    expect(await approval(product.id)).toBe(false);
  });

  it("lists every product, approved or not, to staff only", async () => {
    const farmer = await createUser({ role: "farmer" });
    await createProduct(farmer.id);
    await createProduct(farmer.id, { approved: false });

    const staff = await adminList(request("/api/admin/products", { as: await createUser({ role: "admin" }) }));
    expect(await staff.json()).toHaveLength(2);
    expect((await adminList(request("/api/admin/products", { as: farmer }))).status).toBe(403);
  });
});

describe("product details (Seasonal, how long it keeps, minimum order)", () => {
  it("sends the listing back for review only when the keeping note changes", async () => {
    const farmer = await createUser({ role: "farmer" });
    const product = await createProduct(farmer.id);
    await prisma.product.update({ where: { id: product.id }, data: { unit: "kg" } });

    expect((await patch(product.id, farmer, { seasonal: true, minOrder: 2 })).status).toBe(200);
    expect(await approval(product.id)).toBe(true);

    expect((await patch(product.id, farmer, { storageNote: "A week in the fridge" })).status).toBe(200);
    expect(await approval(product.id)).toBe(false);
    expect(await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).toMatchObject({
      seasonal: true,
      minOrder: 2,
      storageNote: "A week in the fridge",
    });
  });

  it("checks the minimum order against the unit, including when the unit changes", async () => {
    const farmer = await createUser({ role: "farmer" });
    const product = await createProduct(farmer.id);
    await prisma.product.update({ where: { id: product.id }, data: { unit: "kg", minOrder: 1.5 } });

    expect((await patch(product.id, farmer, { unit: "bundle" })).status).toBe(400);
    expect((await patch(product.id, farmer, { unit: "bundle", minOrder: 2 })).status).toBe(200);
    expect((await patch(product.id, farmer, { minOrder: null })).status).toBe(200);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).minOrder).toBeNull();
  });

  it("shows the farmer's email to staff only", async () => {
    const farmer = await createUser({ role: "farmer" });
    const product = await createProduct(farmer.id);

    for (const as of [undefined, await createUser(), farmer]) {
      expect((await (await get(product.id, as)).json()).farmer).not.toHaveProperty("email");
    }
    expect((await (await get(product.id, await createUser({ role: "manager" }))).json()).farmer.email).toBe(farmer.email);
    expect((await (await get(product.id, await createUser({ role: "admin" }))).json()).farmer.email).toBe(farmer.email);
  });
});
