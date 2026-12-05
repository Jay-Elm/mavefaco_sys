import { expect, test } from "@playwright/test";
import { SEED } from "./db";
import { signInBySession } from "./helpers";

test("a product shows when it was harvested, and has no Seasonal tag or minimum order", async ({ page }) => {
  await signInBySession(page, SEED.customer.email);
  await page.goto("/products");
  const card = page.locator("article", { has: page.getByRole("heading", { name: SEED.productDetails }) });
  await expect(card.getByText(/^Harvested Jan 15/)).toBeVisible();
  await expect(card.getByText("Seasonal")).toHaveCount(0);

  await card.getByRole("link", { name: SEED.productDetails }).first().click();
  await expect(page.getByText(/^Harvested Jan 15/)).toBeVisible();
  await expect(page.getByText("How long it keeps")).toHaveCount(0);

  // Lito Cruz has no delivery minimum, and there is no per-product minimum.
  await expect(page.getByText(/Delivers orders of/)).toHaveCount(0);
  await page.getByRole("button", { name: "Add to Cart" }).first().click();
  const dialog = page.getByRole("dialog", { name: `Choose how much ${SEED.productDetails}` });
  await expect(dialog.getByLabel("Quantity in kg")).toHaveValue("0.25");
  await expect(dialog.getByText(/Minimum order/)).toHaveCount(0);
});
