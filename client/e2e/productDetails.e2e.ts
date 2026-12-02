import { expect, test } from "@playwright/test";
import { SEED } from "./db";
import { signInBySession } from "./helpers";

test("a product's Seasonal tag, keeping note and minimum order", async ({ page }) => {
  await signInBySession(page, SEED.customer.email);
  await page.goto("/products");
  const card = page.locator("article", { has: page.getByRole("heading", { name: SEED.productDetails }) });
  await expect(card.getByText("Seasonal")).toBeVisible();

  await card.getByRole("link", { name: SEED.productDetails }).first().click();
  await expect(page.getByText("How long it keeps:")).toBeVisible();
  await expect(page.getByText("3 days in the fridge")).toBeVisible();
  await expect(page.getByRole("definition").filter({ hasText: "2 kg" })).toBeVisible();

  // The dialog starts at the minimum and won't go below it.
  await page.getByRole("button", { name: "Add to Cart" }).first().click();
  const dialog = page.getByRole("dialog", { name: `Choose how much ${SEED.productDetails}` });
  await expect(dialog.getByLabel("Quantity in kg")).toHaveValue("2");
  await expect(dialog.getByRole("button", { name: "Less" })).toBeDisabled();
  await expect(dialog.getByText("Minimum order: 2 kg")).toBeVisible();
  await dialog.getByRole("button", { name: "More" }).click();
  await expect(dialog.getByLabel("Quantity in kg")).toHaveValue("2.25");
});
