import { expect, test } from "@playwright/test";
import { Client } from "pg";
import { SEED, e2eDbUrl } from "./db";
import { signInBySession, signInStaff } from "./helpers";
import { MONTH_NAMES, monthsLabel } from "../src/lib/plantingMonths";

// This month and next, in Philippine time.
const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
const thisMonth = Number(today.slice(5, 7));
const nextMonth = (thisMonth % 12) + 1;
const label = monthsLabel([thisMonth, nextMonth])!;
// The first of the month four months ago: outside those two months.
const offSeason = (() => {
  const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 4);
  return d.toISOString().slice(0, 10);
})();

test.describe.serial("Planting calendar", () => {
  test.beforeAll(async () => {
    // Crop types survive between runs: start Eggplant with no months.
    const db = new Client({ connectionString: e2eDbUrl() });
    await db.connect();
    try {
      await db.query(`UPDATE "CropType" SET "plantingMonths" = '{}' WHERE name = 'Eggplant'`);
    } finally {
      await db.end();
    }
  });

  test("staff tick a crop's best planting months on Crop Types", async ({ page }) => {
    await signInStaff(page, SEED.manager.email);
    await page.goto("/dashboard/crop-types");
    await page.getByLabel("Search crops").fill("talong");
    const row = page.getByRole("row", { name: /^Eggplant/ });
    await expect(row.getByRole("cell", { name: "Not set" }).last()).toBeVisible();
    await row.getByRole("button", { name: "Edit" }).click();

    // The row being edited (the Add a crop form above has month buttons too).
    const editor = page.getByRole("cell").filter({ has: page.getByRole("button", { name: "Save" }) });
    for (const m of [thisMonth, nextMonth]) await editor.getByRole("button", { name: MONTH_NAMES[m - 1], exact: true }).click();
    await expect(editor.getByRole("button", { name: MONTH_NAMES[thisMonth - 1], exact: true })).toHaveAttribute("aria-pressed", "true");
    await editor.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("row", { name: /^Eggplant/ }).getByRole("cell", { name: label, exact: true })).toBeVisible();
  });

  test("farmers see them on the Market page and when recording a planting", async ({ page }) => {
    // By session: password logins are rate-limited per address, and other tests use them.
    await signInBySession(page, SEED.farmer.email);
    await page.goto("/farmer/market");
    const season = page.getByRole("region", { name: /^Good to plant in / });
    await expect(season.getByRole("listitem").filter({ hasText: "Eggplant" })).toContainText(`(${label})`);

    await page.goto("/farmer/crops/new");
    const crop = page.getByRole("combobox", { name: "Crop" });
    await crop.click();
    await crop.fill("talong");
    await page.getByRole("option", { name: /^Eggplant/ }).click();
    await expect(page.getByText(`Best planted: ${label}.`)).toBeVisible();

    const outside = page.getByRole("note").filter({ hasText: "outside the best planting months" });
    await expect(outside).toHaveCount(0);
    await page.getByLabel("Planting date").fill(offSeason);
    await expect(outside).toHaveText(`This date is outside the best planting months for Eggplant (${label}). You can still record it.`);
  });
});
