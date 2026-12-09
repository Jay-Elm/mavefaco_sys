import { expect, test } from "@playwright/test";
import { Client } from "pg";
import { SEED, e2eDbUrl } from "./db";
import { signIn, signInBySession, signInStaff } from "./helpers";

// In order: staff link a listing to its crop, and the Market pages then count it.
test.describe.serial("Staff: crops, products and the Market", () => {
  test("Crop Types finds a crop by a local name, Garlic included", async ({ page }) => {
    await signInStaff(page, SEED.manager.email);
    await page.goto("/dashboard/crop-types");
    await expect(page.getByRole("heading", { name: "Crop Types" })).toBeVisible();

    const search = page.getByLabel("Search crops");
    await search.fill("bawang");
    await expect(page.getByRole("cell", { name: /^Garlic/ })).toBeVisible();
    await search.fill("talong");
    await expect(page.getByRole("cell", { name: /^Eggplant/ })).toBeVisible();
  });

  test("Products: icons are named, and staff link a listing to its crop", async ({ page }) => {
    await signInStaff(page, SEED.manager.email);
    await page.goto("/dashboard/products");

    // The seeded listings start without a crop.
    await page.getByRole("button", { name: "3 not linked to a crop" }).click();
    const row = page.getByRole("row", { name: new RegExp(SEED.product) });
    await expect(row.getByRole("img", { name: "Approved" })).toBeVisible();
    const suspend = row.getByRole("button", { name: "Suspend" });
    await expect(suspend).toBeVisible();
    // The label shows on hover.
    await suspend.hover();
    await expect(row.getByRole("tooltip").filter({ hasText: "Suspend" })).toBeVisible();

    const crop = row.getByRole("combobox", { name: "Crop" });
    await crop.click();
    await crop.fill("talong");
    await page.getByRole("option", { name: /^Eggplant/ }).click();
    await expect(page.getByRole("button", { name: "2 not linked to a crop" })).toBeVisible();
  });

  test("Market: the linked crop shows for staff and farmers", async ({ page }) => {
    await signInStaff(page, SEED.manager.email);
    await page.goto("/dashboard/market");
    // A local name finds the crop, as the search box suggests.
    await page.getByLabel("Search crops").fill("talong");
    await expect(page.getByRole("cell", { name: /Eggplant/ }).first()).toBeVisible();

    await page.context().clearCookies();
    await signIn(page, SEED.farmer.email);
    await page.goto("/farmer/market");
    await page.getByLabel("Search crops").fill("eggplant");
    await expect(page.getByRole("cell", { name: /Eggplant/ }).first()).toBeVisible();
  });

  test("Market: a crop PSA prices only for the Bicol region shows the Bicol price", async ({ page }) => {
    const db = new Client({ connectionString: e2eDbUrl() });
    await db.connect();
    await db.query(
      `INSERT INTO "MarketPrice" ("cropTypeId", area, year, month, "pricePerKg", "fetchedAt")
       SELECT id, 'bicol', 2026, 8, 61.5, now() FROM "CropType" WHERE name = 'Eggplant'
       ON CONFLICT DO NOTHING`,
    );
    await db.query(`DELETE FROM "MarketPrice" WHERE area = 'albay' AND "cropTypeId" = (SELECT id FROM "CropType" WHERE name = 'Eggplant')`);
    await db.end();

    await signInStaff(page, SEED.manager.email);
    await page.goto("/dashboard/market");
    await page.getByLabel("Search crops").fill("eggplant");
    const row = page.getByRole("row", { name: /Eggplant/ }).first();
    await expect(row.getByRole("cell", { name: /₱61\.50\/kg\s*Bicol, August 2026/ })).toBeVisible();
  });

  test("Market: what to plant now, and the crop's 5-year prices and forecast", async ({ page }) => {
    // A stored forecast (computed after each PSA update) from two months ago to 14 months ahead, and 5 years of Albay prices.
    const now = new Date();
    const base = now.getFullYear() * 12 + now.getMonth();
    const points = Array.from({ length: 17 }, (_, k) => {
      const t = base - 2 + k;
      return { year: Math.floor(t / 12), period: (t % 12) + 1, value: 60, lower: 50, upper: 70 };
    });
    const db = new Client({ connectionString: e2eDbUrl() });
    await db.connect();
    const { rows } = await db.query(
      `UPDATE "CropType" SET "daysToHarvestMin" = COALESCE("daysToHarvestMin", 60), "daysToHarvestMax" = COALESCE("daysToHarvestMax", 90)
       WHERE name = 'Eggplant' RETURNING id`,
    );
    const id = rows[0].id;
    await db.query(
      `INSERT INTO "MarketPrice" ("cropTypeId", area, year, month, "pricePerKg", "fetchedAt")
       SELECT $1, 'albay', t / 12, t % 12 + 1, 50 + (t % 12), now() FROM generate_series($2::int, $3::int) t
       ON CONFLICT DO NOTHING`,
      [id, base - 62, base - 3],
    );
    await db.query(
      `INSERT INTO "CropForecast" ("cropTypeId", series, area, method, mape, "mapeHoltWinters", "mapeNaive", "lastYear", "lastPeriod", observations, points)
       VALUES ($1, 'price', 'albay', 'holt-winters', 12.5, 12.5, 20, $2, $3, 60, $4)
       ON CONFLICT ("cropTypeId", series) DO UPDATE SET points = EXCLUDED.points`,
      [id, Math.floor((base - 3) / 12), ((base - 3) % 12) + 1, JSON.stringify(points)],
    );
    await db.end();

    await signInBySession(page, SEED.farmer.email);
    await page.goto("/farmer/market");
    const card = page.getByRole("listitem").filter({ hasText: /Eggplant/ }).filter({ hasText: "Forecast price at harvest" }).first();
    await expect(card).toContainText("₱60.00/kg");
    await expect(card).toContainText(/prices in Albay averaged/);
    await card.getByRole("button", { name: "See its forecast" }).click();
    await expect(page.locator("figcaption", { hasText: /Eggplant: farmgate price per kg, Albay, last 5 years and forecast/ })).toBeVisible();
    await expect(page.getByText(/off by 13% on average \(same month last year: 20%\)/)).toBeVisible();
    await page.getByText("Month by month").click();
    await expect(page.getByRole("cell", { name: "₱50.00–₱70.00" }).first()).toBeVisible();
  });
});
