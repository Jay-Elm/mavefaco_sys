import { expect, test } from "@playwright/test";
import { SEED } from "./db";
import { signIn } from "./helpers";

test("the Farmers page lists farmers and finds one by name", async ({ page }) => {
  await page.goto("/products");
  await page.getByRole("link", { name: "Farmers" }).first().click();
  await expect(page).toHaveURL(/\/sellers$/);
  await expect(page.getByRole("heading", { name: SEED.farmer.name })).toBeVisible();
  await expect(page.getByRole("heading", { name: SEED.farmerNoGcash.name })).toBeVisible();

  await page.getByRole("searchbox", { name: "Search farmers" }).fill(SEED.farmerNoGcash.name.split(" ")[0]);
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByRole("heading", { name: SEED.farmerNoGcash.name })).toBeVisible();
  await expect(page.getByRole("heading", { name: SEED.farmer.name })).toHaveCount(0);

  await page.getByRole("heading", { name: SEED.farmerNoGcash.name }).click();
  await expect(page).toHaveURL(/\/sellers\/\d+$/);
  await expect(page.getByRole("link", { name: "All farmers" })).toBeVisible();
});

test("store pages send a farmer to their dashboard", async ({ page }) => {
  await signIn(page, SEED.farmer.email);
  for (const path of ["/products", "/sellers"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/farmer$/);
  }
});

test("store pages never send a farmer's email to the browser", async ({ page }) => {
  for (const path of ["/", "/products", "/sellers"]) {
    const html = await (await page.request.get(path)).text();
    for (const email of [SEED.farmer.email, SEED.farmerNoGcash.email]) expect(html, `${path} leaks ${email}`).not.toContain(email);
  }
});
