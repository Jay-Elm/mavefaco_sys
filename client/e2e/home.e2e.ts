import { expect, test } from "@playwright/test";
import { Client } from "pg";
import { e2eDbUrl } from "./db";

test("home page: two banners until 'Show all banners', and one row of announcements", async ({ page }) => {
  const db = new Client({ connectionString: e2eDbUrl() });
  await db.connect();
  for (const [i, title] of ["First banner", "Second banner", "Third banner"].entries())
    await db.query(`INSERT INTO "Banner" (title, "displayOrder") VALUES ($1, $2)`, [title, i + 1]);
  const author = (await db.query(`SELECT id FROM "User" WHERE role = 'manager' LIMIT 1`)).rows[0].id;
  for (const title of ["News one", "News two", "News three"])
    await db.query(`INSERT INTO "Announcement" (title, body, "authorId") VALUES ($1, 'b', $2)`, [title, author]);
  await db.end();

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  const third = page.getByRole("heading", { name: "Third banner" });
  await expect(page.getByRole("heading", { name: "Second banner" })).toBeVisible();
  await expect(third).toHaveCount(0);
  await page.getByRole("button", { name: "Show all banners (3)" }).click();
  await expect(third).toBeVisible();
  await page.getByRole("button", { name: "Show fewer banners" }).click();
  await expect(third).toHaveCount(0);

  // Two announcement cards, the third under "View all".
  await expect(page.locator("#announcements-heading ~ * article, section[aria-labelledby='announcements-heading'] article")).toHaveCount(2);
  await expect(page.getByRole("button", { name: /View all announcements \(3\)/ }).first()).toBeVisible();
});

test("home page: the harvest board opens the crops past the first two", async ({ page }) => {
  const db = new Client({ connectionString: e2eDbUrl() });
  await db.connect();
  const farmer = (await db.query(`SELECT id FROM "User" WHERE role = 'farmer' AND "deletedAt" IS NULL LIMIT 1`)).rows[0].id;
  const crops = (await db.query(`SELECT id, name FROM "CropType" ORDER BY name LIMIT 4`)).rows as { id: number; name: string }[];
  expect(crops).toHaveLength(4);
  const ids: number[] = [];
  for (const crop of crops) {
    const r = await db.query(
      `INSERT INTO "Planting" ("plantedOn", "harvestStart", "harvestEnd", "farmerId", "cropTypeId", "updatedAt")
       VALUES (CURRENT_DATE - 60, CURRENT_DATE - 1, CURRENT_DATE + 1, $1, $2, now()) RETURNING id`,
      [farmer, crop.id],
    );
    ids.push(r.rows[0].id);
  }

  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    const board = page.locator("section[aria-labelledby='harvest-board-title']");
    const rows = board.locator("li.board-row");
    await expect(rows).toHaveCount(2);
    await board.getByRole("button", { name: "and 2 more crops" }).click();
    await expect(rows).toHaveCount(4);
    for (const crop of crops) await expect(board.getByText(crop.name, { exact: true })).toBeVisible();
    await board.getByRole("button", { name: "Show fewer" }).click();
    await expect(rows).toHaveCount(2);
  } finally {
    await db.query(`DELETE FROM "Planting" WHERE id = ANY($1)`, [ids]);
    await db.end();
  }
});
