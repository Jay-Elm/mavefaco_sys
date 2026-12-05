import { expect, test } from "@playwright/test";
import { Client } from "pg";
import { SEED, e2eDbUrl } from "./db";
import { signInStaff } from "./helpers";

// A GCash order the customer cancelled after paying, whose refund the farmer
// still hasn't marked sent four days later.
test("staff Orders: a heads-up and a badge for refunds the farmer still owes", async ({ page }) => {
  const db = new Client({ connectionString: e2eDbUrl() });
  await db.connect();
  let orderId = 0;
  try {
    const { rows } = await db.query(
      `INSERT INTO "Order" ("customerId", "totalAmount", status, "paymentMethod", "paymentStatus", "refundDueAt")
       SELECT id, 150, 'cancelled', 'gcash', 'refund_due', (now() AT TIME ZONE 'UTC') - interval '4 days' FROM "User" WHERE email = $1
       RETURNING id`,
      [SEED.customer.email],
    );
    orderId = rows[0].id;
    await db.query(
      `INSERT INTO "OrderItem" ("orderId", "productId", quantity, price) SELECT $1, id, 3, 50 FROM "Product" WHERE name = $2`,
      [orderId, SEED.product],
    );

    await signInStaff(page, SEED.manager.email);
    await page.goto("/dashboard/orders");

    // The sidebar counts it, and the page says who owes it and for how long.
    await expect(page.getByRole("link", { name: /Orders/ }).getByText("1", { exact: true })).toBeVisible();
    const notice = page.getByRole("status").filter({ hasText: "GCash refund is due" });
    await expect(notice).toContainText("1 GCash refund is due, 1 waiting 3 days or more");
    await expect(notice).toContainText(`#${orderId}`);
    await expect(notice).toContainText(`farmer ${SEED.farmer.name}`);
    await expect(notice).toContainText("waiting 4 days (overdue)");

    await notice.getByRole("button", { name: "Show refunds due" }).click();
    const row = page.getByRole("row", { name: new RegExp(`#${orderId}`) });
    await expect(row.getByText("Refund due · 4 days")).toBeVisible();
    await expect(page.getByText("1 of")).toBeVisible();
    await page.screenshot({ path: "test-results/refunds-due.png", fullPage: true });
  } finally {
    if (orderId) {
      await db.query(`DELETE FROM "OrderItem" WHERE "orderId" = $1`, [orderId]);
      await db.query(`DELETE FROM "Order" WHERE id = $1`, [orderId]);
    }
    await db.end();
  }
});
