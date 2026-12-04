import { describe, expect, it } from "vitest";
import { GET } from "./route";
import { prisma } from "@/lib/prisma";
import { STORE_PAGE_SIZE } from "@/lib/storeProducts";
import { createProduct, createUser, request } from "@/test-utils/integration/helpers";

type Page = { products: { id: number; name: string; farmer: Record<string, unknown> }[]; total: number };
const browse = async (qs: string) => {
  const res = await GET(request(`/api/products/browse?${qs}`));
  return { status: res.status, body: (await res.json()) as Page };
};

describe("GET /api/products/browse (All Products, Load more)", () => {
  it("pages through every live listing once, newest first, without farmer emails", async () => {
    const farmer = await createUser({ role: "farmer" });
    const total = STORE_PAGE_SIZE + 5;
    // The same createdAt for all: the id decides the order, so pages can't overlap.
    const createdAt = new Date("2026-11-01T00:00:00Z");
    for (let i = 0; i < total; i++) {
      const p = await createProduct(farmer.id, { name: `Item ${i}` });
      await prisma.product.update({ where: { id: p.id }, data: { createdAt } });
    }
    await createProduct(farmer.id, { name: "Pending", approved: false });

    const first = await browse("skip=0");
    expect(first.body.total).toBe(total);
    expect(first.body.products).toHaveLength(STORE_PAGE_SIZE);
    const second = await browse(`skip=${STORE_PAGE_SIZE}`);
    expect(second.body.products).toHaveLength(5);

    const ids = [...first.body.products, ...second.body.products].map((p) => p.id);
    expect(new Set(ids).size).toBe(total);
    expect(ids).toEqual([...ids].sort((a, b) => b - a));
    expect(first.body.products[0].farmer).toEqual({ id: farmer.id, name: farmer.name });
  });

  it("lists one farmer's products for their page, with the other filters", async () => {
    const mario = await createUser({ role: "farmer" });
    const lito = await createUser({ role: "farmer" });
    await createProduct(mario.id, { name: "Mario Tomato", price: 40 });
    await createProduct(mario.id, { name: "Mario Okra", price: 60 });
    await createProduct(lito.id, { name: "Lito Tomato", price: 40 });

    const all = await browse(`skip=0&farmerId=${mario.id}`);
    expect(all.body.total).toBe(2);
    expect(all.body.products.map((p) => p.name).sort()).toEqual(["Mario Okra", "Mario Tomato"]);
    const tomatoes = await browse(`skip=0&farmerId=${mario.id}&search=tomato`);
    expect(tomatoes.body.products.map((p) => p.name)).toEqual(["Mario Tomato"]);
  });

  it("keeps the page's filters", async () => {
    const farmer = await createUser({ role: "farmer" });
    await createProduct(farmer.id, { name: "Red Tomato", price: 40 });
    await createProduct(farmer.id, { name: "Green Tomato", price: 90 });
    await createProduct(farmer.id, { name: "Okra", price: 40 });

    const { body } = await browse("skip=0&search=tomato&maxPrice=50");
    expect(body.total).toBe(1);
    expect(body.products.map((p) => p.name)).toEqual(["Red Tomato"]);
  });

  it("refuses a bad skip", async () => {
    expect((await browse("skip=-3")).status).toBe(400);
    expect((await browse("skip=abc")).status).toBe(400);
  });
});
