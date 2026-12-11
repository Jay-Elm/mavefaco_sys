import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";
import { GET as purchases } from "./purchases/route";
import { DELETE as deleteCategory } from "@/app/api/categories/[id]/route";
import { GET as advisory } from "@/app/api/farmer/advisory/route";
import { GET as staffAdvisory } from "@/app/api/admin/advisory/route";
import { POST as upload } from "@/app/api/upload/route";
import { prisma } from "@/lib/prisma";
import { createCropType, createPlanting, createProduct, createUser, params, request, sessionToken, type SessionUser } from "@/test-utils/integration/helpers";
import { fakeStorage } from "@/test-utils/integration/storage";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

type Report = {
  summary: { totalProducts: number; approvedProducts: number; totalTransactions: number; totalOrders: number; totalRevenue: number };
  salesByMonth: { month: string; orders: number; transactions: number; revenue: number }[];
  salesByDay: { day: string; orders: number; transactions: number; revenue: number }[];
  topProducts: { name: string; unitsSold: number; revenue: number }[];
  salesByCategory: { unitsSold: number }[];
  farmerPerformance: { id: number; unitsSold: number; productCount: number }[];
};
const report = async (as: SessionUser, period?: string) =>
  (await (await GET(request(`/api/admin/reports${period ? `?period=${period}` : ""}`, { as }))).json()) as Report;

async function order(customerId: number, productId: number, quantity: number, status: string, createdAt?: Date) {
  return prisma.order.create({
    data: { customerId, totalAmount: 10 * quantity, status, ...(createdAt && { createdAt }), items: { create: [{ productId, quantity, price: 10 }] } },
  });
}

describe("GET /api/admin/reports accuracy (L7)", () => {
  it("counts units sold from delivered orders only, like revenue", async () => {
    const admin = await createUser({ role: "admin" });
    const farmer = await createUser({ role: "farmer" });
    const customer = await createUser();
    const product = await createProduct(farmer.id, { name: "Pechay" });
    await order(customer.id, product.id, 3, "delivered");
    await order(customer.id, product.id, 5, "pending");
    await order(customer.id, product.id, 7, "cancelled");

    const r = await report(admin);

    expect(r.topProducts).toEqual([expect.objectContaining({ name: "Pechay", unitsSold: 3, revenue: 30 })]);
    expect(r.salesByCategory[0].unitsSold).toBe(3);
    expect(r.farmerPerformance.find((f) => f.id === farmer.id)!.unitsSold).toBe(3);
  });

  it("buckets orders by Philippine month, not UTC month", async () => {
    const admin = await createUser({ role: "admin" });
    const farmer = await createUser({ role: "farmer" });
    const product = await createProduct(farmer.id);
    // 2026-10-01 07:00 in Manila = 2026-09-30 23:00 UTC.
    await order((await createUser()).id, product.id, 1, "delivered", new Date("2026-09-30T23:00:00Z"));

    expect((await report(admin)).salesByMonth.map((m) => m.month)).toEqual(["2026-10"]);
  });

  it("counts delivered orders as transactions, and breaks a month or a day down by Philippine day", async () => {
    const admin = await createUser({ role: "admin" });
    const product = await createProduct((await createUser({ role: "farmer" })).id);
    const customer = (await createUser()).id;
    // Nov 5, 07:00 Manila = Nov 4, 23:00 UTC.
    await order(customer, product.id, 2, "delivered", new Date("2026-11-04T23:00:00Z"));
    await order(customer, product.id, 4, "cancelled", new Date("2026-11-05T03:00:00Z"));
    await order(customer, product.id, 1, "delivered", new Date("2026-11-20T03:00:00Z"));
    await order(customer, product.id, 9, "delivered", new Date("2026-12-01T03:00:00Z"));

    const all = await report(admin);
    expect(all.summary).toMatchObject({ totalTransactions: 3, totalOrders: 4, totalRevenue: 120 });
    expect(all.salesByDay).toEqual([]);
    expect(all.salesByMonth.find((m) => m.month === "2026-11")).toEqual({ month: "2026-11", orders: 3, transactions: 2, revenue: 30 });

    const month = await report(admin, "2026-11");
    expect(month.summary).toMatchObject({ totalTransactions: 2, totalOrders: 3, totalRevenue: 30 });
    expect(month.salesByDay).toEqual([
      { day: "2026-11-05", orders: 2, transactions: 1, revenue: 20 },
      { day: "2026-11-20", orders: 1, transactions: 1, revenue: 10 },
    ]);

    const day = await report(admin, "2026-11-05");
    expect(day.summary).toMatchObject({ totalTransactions: 1, totalOrders: 2, totalRevenue: 20 });
    expect(day.salesByDay).toEqual([{ day: "2026-11-05", orders: 2, transactions: 1, revenue: 20 }]);

    const csv = await purchases(request("/api/admin/reports/purchases?period=2026-11-05", { as: admin }));
    expect(((await csv.json()) as { rows: unknown[] }).rows).toHaveLength(2);
  });

  it("leaves archived products out of product counts", async () => {
    const admin = await createUser({ role: "admin" });
    const farmer = await createUser({ role: "farmer" });
    await createProduct(farmer.id);
    const archived = await createProduct(farmer.id);
    await prisma.product.update({ where: { id: archived.id }, data: { archivedAt: new Date() } });

    const r = await report(admin);

    expect(r.summary).toMatchObject({ totalProducts: 1, approvedProducts: 1 });
    expect(r.farmerPerformance.find((f) => f.id === farmer.id)!.productCount).toBe(1);
  });
});

describe("category deletion message (L9)", () => {
  it("explains when only archived products still use a category", async () => {
    const manager = await createUser({ role: "manager" });
    const product = await createProduct((await createUser({ role: "farmer" })).id);
    await prisma.product.update({ where: { id: product.id }, data: { archivedAt: new Date() } });

    const res = await deleteCategory(
      request(`/api/categories/${product.categoryId}`, { method: "DELETE", as: manager }),
      params({ id: String(product.categoryId) }),
    );

    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Cannot delete: 1 archived product(s) kept for past orders still use this category");
  });
});

describe("farmer advisory (L10)", () => {
  it("shares reports under the crop type's name, never the farmer's listing or name", async () => {
    const farmer = await createUser({ role: "farmer", name: "Juan Farmer" });
    const listing = await createProduct(farmer.id, { name: "Secret new variety", approved: false });
    const eggplant = await createCropType({ name: "Eggplant" });
    const planting = await createPlanting(farmer.id, { cropTypeId: eggplant.id, productId: listing.id });
    await prisma.cropLog.create({
      data: { plantingId: planting.id, type: "pest_disease", note: "Fruit borer", observedOn: new Date() },
    });

    const res = await advisory(request("/api/farmer/advisory", { as: await createUser({ role: "farmer" }) }));
    const body = await res.text();

    expect(JSON.parse(body)).toMatchObject([{ cropType: "Eggplant", type: "pest_disease", farms: 1, notes: [{ note: "Fruit borer" }] }]);
    expect(body).not.toContain("Secret new variety");
    expect(body).not.toContain("Juan Farmer");
  });

  it("is shown to staff the same way, still without naming farms; other roles can't use the staff one", async () => {
    const farmer = await createUser({ role: "farmer", name: "Juan Farmer" });
    const ampalaya = await createCropType({ name: "Ampalaya" });
    const planting = await createPlanting(farmer.id, { cropTypeId: ampalaya.id });
    await prisma.cropLog.create({ data: { plantingId: planting.id, type: "weather_impact", note: "Flooded rows", observedOn: new Date() } });

    for (const role of ["admin", "manager"] as const) {
      const res = await staffAdvisory(request("/api/admin/advisory", { as: await createUser({ role }) }));
      const body = await res.text();
      expect(JSON.parse(body)).toMatchObject([{ cropType: "Ampalaya", type: "weather_impact", farms: 1, notes: [{ note: "Flooded rows" }] }]);
      expect(body).not.toContain("Juan Farmer");
    }
    expect((await staffAdvisory(request("/api/admin/advisory"))).status).toBe(401);
    for (const role of ["customer", "farmer"] as const) {
      expect((await staffAdvisory(request("/api/admin/advisory", { as: await createUser({ role }) }))).status).toBe(403);
    }
  });
});

describe("POST /api/upload (L5)", () => {
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const send = (as: SessionUser) => {
    const form = new FormData();
    form.append("file", new File([PNG], "photo.png", { type: "image/png" }));
    return upload(new NextRequest("http://localhost:3000/api/upload", {
      method: "POST",
      headers: { cookie: `token=${sessionToken(as)}` },
      body: form,
    }));
  };

  it("accepts product photos from farmers", async () => {
    fakeStorage();
    expect((await send(await createUser({ role: "farmer" }))).status).toBe(200);
  });

  it("refuses customers, so the public bucket isn't free image hosting", async () => {
    const calls = fakeStorage();
    expect((await send(await createUser())).status).toBe(403);
    expect(calls).toEqual([]);
  });
});

describe("Reports by month or year", () => {
  // Nov 30, 11 p.m. and Dec 1, 7 a.m. in the Philippines (UTC+8).
  const LATE_NOV = new Date("2026-11-30T15:00:00Z");
  const EARLY_DEC = new Date("2026-11-30T23:00:00Z");

  async function setup() {
    const admin = await createUser({ role: "admin" });
    const farmer = await createUser({ role: "farmer" });
    const customer = await createUser({ name: "Liza Santos" });
    const product = await createProduct(farmer.id, { name: "Sitaw" });
    await order(customer.id, product.id, 2, "delivered", LATE_NOV);
    await order(customer.id, product.id, 3, "delivered", EARLY_DEC);
    await order(customer.id, product.id, 4, "delivered", new Date("2025-06-15T04:00:00Z"));
    return { admin, farmer, customer };
  }
  type Filtered = Report & { period: string | null; orderMonths: string[]; summary: { totalOrders: number; totalRevenue: number } };
  const get = async (as: SessionUser, period: string) =>
    (await (await GET(request(`/api/admin/reports?period=${period}`, { as }))).json()) as Filtered;

  it("counts only the chosen month, in Philippine time", async () => {
    const { admin } = await setup();
    const nov = await get(admin, "2026-11");
    expect(nov.period).toBe("2026-11");
    expect(nov.summary.totalOrders).toBe(1);
    expect(nov.summary.totalRevenue).toBe(20);
    expect(nov.topProducts[0].unitsSold).toBe(2);
    expect((await get(admin, "2026-12")).summary.totalOrders).toBe(1);
    expect((await get(admin, "2026")).summary.totalOrders).toBe(2);
  });

  it("all time when the period is missing or not a month, with every month that has orders", async () => {
    const { admin } = await setup();
    for (const p of ["", "all", "2026-13"]) {
      const r = await get(admin, p);
      expect(r.period).toBeNull();
      expect(r.summary.totalOrders).toBe(3);
    }
    expect((await get(admin, "2026-11")).orderMonths).toEqual(["2026-12", "2026-11", "2025-06"]);
  });

  it("downloads a year's purchases, one row per item, names only", async () => {
    const { admin, farmer } = await setup();
    const res = await purchases(request("/api/admin/reports/purchases?period=2026", { as: admin }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.period).toBe("2026");
    expect(body.rows).toHaveLength(2);
    expect(body.rows[0]).toMatchObject({ customer: "Liza Santos", farmer: farmer.name, product: "Sitaw", quantity: 2, unitPrice: 10, lineTotal: 20, status: "delivered" });
    expect(JSON.stringify(body)).not.toMatch(/@test\.local/);
  });

  it("purchases need a period and staff", async () => {
    const { admin, customer, farmer } = await setup();
    expect((await purchases(request("/api/admin/reports/purchases", { as: admin }))).status).toBe(400);
    for (const as of [customer, farmer])
      expect((await purchases(request("/api/admin/reports/purchases?period=2026", { as }))).status).toBe(403);
  });
});
