import { describe, expect, it } from "vitest";
import { PUT } from "./route";
import { GET as me } from "../route";
import { prisma } from "@/lib/prisma";
import { deleteUserAccount } from "@/lib/deleteAccount";
import { farmerDirectory, publicFarmer } from "@/lib/farmers";
import { createCropType, createPlanting, createProduct, createUser, request, type SessionUser } from "@/test-utils/integration/helpers";

const save = (as: SessionUser, body: unknown) => PUT(request("/api/users/me/farm", { method: "PUT", as, body }));

describe("PUT /api/users/me/farm", () => {
  it("saves a farmer's location and note, and empty clears them", async () => {
    const farmer = await createUser({ role: "farmer" });
    const res = await save(farmer, { location: "  Buang, Tabaco City ", about: "Vegetables since 2010." });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ farmLocation: "Buang, Tabaco City", farmAbout: "Vegetables since 2010.", deliveryMinimum: null });
    const profile = await (await me(request("/api/users/me", { as: farmer }))).json();
    expect(profile.farmLocation).toBe("Buang, Tabaco City");

    expect(await (await save(farmer, { location: "", about: "   " })).json()).toEqual({ farmLocation: null, farmAbout: null, deliveryMinimum: null });
  });

  it("saves a delivery minimum in pesos; blank or 0 clears it, and leaving it out keeps it", async () => {
    const farmer = await createUser({ role: "farmer" });
    expect((await (await save(farmer, { deliveryMinimum: "300" })).json()).deliveryMinimum).toBe(300);
    expect((await (await me(request("/api/users/me", { as: farmer }))).json()).deliveryMinimum).toBe(300);
    // An older form that doesn't send it leaves it alone.
    expect((await (await save(farmer, { location: "Buang" })).json()).deliveryMinimum).toBe(300);
    expect((await (await save(farmer, { deliveryMinimum: 249.5 })).json()).deliveryMinimum).toBe(249.5);
    expect((await (await save(farmer, { deliveryMinimum: "" })).json()).deliveryMinimum).toBeNull();
    await save(farmer, { deliveryMinimum: 100 });
    expect((await (await save(farmer, { deliveryMinimum: 0 })).json()).deliveryMinimum).toBeNull();

    for (const bad of [-5, "abc", 100001, 10.555]) expect((await save(farmer, { deliveryMinimum: bad })).status).toBe(400);
  });

  it("is for farmers only, and limits the length", async () => {
    expect((await save(await createUser(), { location: "Tabaco" })).status).toBe(403);
    const farmer = await createUser({ role: "farmer" });
    expect((await save(farmer, { location: "x".repeat(101) })).status).toBe(400);
    expect((await save(farmer, { about: "x".repeat(501) })).status).toBe(400);
  });

  it("is erased with the account", async () => {
    const farmer = await createUser({ role: "farmer" });
    await save(farmer, { location: "Buang", about: "My farm" });
    await deleteUserAccount(farmer.id);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: farmer.id } });
    expect(after.farmLocation).toBeNull();
    expect(after.farmAbout).toBeNull();
  });
});

describe("Farmers page", () => {
  it("lists farmers with their crops; search matches name, place or crop", async () => {
    const eggplant = await createCropType({ name: "Eggplant" });
    const pechay = await createCropType({ name: "Pechay" });
    const ana = await createUser({ role: "farmer", name: "Ana Reyes" });
    await save(ana, { location: "Buang, Tabaco City" });
    const p = await createProduct(ana.id, { name: "Talong" });
    await prisma.product.update({ where: { id: p.id }, data: { cropTypeId: eggplant.id } });
    const ben = await createUser({ role: "farmer", name: "Ben Cruz" });
    await createPlanting(ben.id, { cropTypeId: pechay.id });
    await createUser({ name: "A Customer" });

    const all = await farmerDirectory(null);
    expect(all.map((f) => f.name).sort()).toEqual(["Ana Reyes", "Ben Cruz"]);
    expect(all.find((f) => f.id === ana.id)).toMatchObject({ crops: ["Eggplant"], productCount: 1, farmLocation: "Buang, Tabaco City" });
    expect(all.find((f) => f.id === ben.id)).toMatchObject({ crops: ["Pechay"], productCount: 0 });
    expect(Object.keys(all[0])).not.toContain("email");

    expect((await farmerDirectory("buang")).map((f) => f.id)).toEqual([ana.id]);
    expect((await farmerDirectory("pechay")).map((f) => f.id)).toEqual([ben.id]);
    expect((await farmerDirectory("talong")).map((f) => f.id)).toEqual([ana.id]);
    expect(await farmerDirectory("nothing like this")).toEqual([]);
  });

  it("leaves out deleted farmers", async () => {
    const farmer = await createUser({ role: "farmer" });
    await deleteUserAccount(farmer.id);
    expect(await farmerDirectory(null)).toEqual([]);
    expect(await publicFarmer(farmer.id)).toBeNull();
  });
});
