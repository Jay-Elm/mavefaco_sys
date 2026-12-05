import { expect, test } from "@playwright/test";
import { SEED } from "./db";
import { addToCart, saveLocation, signIn, signInBySession } from "./helpers";

/** The farmer of the customer's latest order, from the orders API. */
async function farmerId(page: import("@playwright/test").Page) {
  const res = await page.request.get("/api/customer/orders");
  const orders = await res.json();
  return orders[0].farmer.id as number;
}

// One story, in order: the same order moves from customer to farmer.
test.describe.serial("GCash order, paid and shipped", () => {
  test("Buy Now opens a dialog with only Buy", async ({ page }) => {
    await signIn(page, SEED.customer.email);
    await page.goto("/products");
    await page.getByRole("link", { name: SEED.product }).first().click();
    await page.getByRole("button", { name: "Buy Now" }).click();
    const dialog = page.getByRole("dialog", { name: `Choose how much ${SEED.product}` });
    await expect(dialog.getByRole("button", { name: "Buy", exact: true })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Add to Cart" })).toHaveCount(0);
    await dialog.getByRole("button", { name: "Close" }).click();
  });

  test("a guest can browse the shop", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: "All Products" }).first()).toBeVisible();
    await page.goto("/products");
    await expect(page.getByRole("link", { name: SEED.product }).first()).toBeVisible();
  });

  test("a customer orders with GCash and enters the reference", async ({ page }) => {
    await signIn(page, SEED.customer.email);
    await addToCart(page, SEED.product);

    await page.goto("/cart");
    const payment = page.getByLabel("Payment Method");
    // GCash turns on once checkout knows this farmer has it.
    await expect(payment.locator('option[value="gcash"]')).toBeEnabled();
    await payment.selectOption("gcash");
    await expect(page.getByText("enter the reference number in My Orders")).toBeVisible();
    await page.getByRole("button", { name: "Place Order" }).click();

    await expect(page).toHaveURL(/\/customer\/orders/);
    await page.getByRole("button", { name: /Order #1/ }).click();
    // The quantity dialog starts at 0.25 kg: 0.25 × ₱80.
    await expect(page.getByText(`Pay ₱20.00 to ${SEED.farmer.gcashName} by GCash`)).toBeVisible();
    await expect(page.getByText("0918 123 4567")).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy number" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy amount" })).toBeVisible();

    // Pasted with spaces it keeps all 13 digits; extra digits are dropped.
    const reference = page.getByLabel("Reference number");
    await reference.fill("1234 567 891234 99");
    await expect(reference).toHaveValue("1234567891234");
    await expect(page.getByText("13 of 13 digits")).toBeVisible();
    await page.getByLabel("Your GCash name").fill(SEED.customer.name);
    await page.getByLabel("Paid from number").fill("0917 123 4567");
    await page.getByRole("button", { name: "I've paid" }).click();
    await expect(page.getByText(/Payment sent \(reference 1234567891234\)/)).toBeVisible();
  });

  test("the farmer confirms the payment, then marks it ready for pickup", async ({ page }) => {
    await signIn(page, SEED.farmer.email);
    await page.goto("/farmer/orders");

    // A pickup order: "Ready for Pickup", or straight to "Mark Picked Up".
    const ship = page.getByRole("button", { name: "Ready for Pickup" });
    // Accept first; both wait for the payment.
    await page.getByRole("button", { name: "Accept" }).click();
    await expect(ship).toBeDisabled();
    await expect(page.getByRole("button", { name: "Mark Picked Up" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Mark Shipped" })).toHaveCount(0);

    await page.getByRole("button", { name: "Payment received" }).click();
    await page.getByRole("button", { name: "Yes, it arrived" }).click();
    await expect(page.getByText("GCash: paid")).toBeVisible();

    // Opened, the order takes the day it should be ready (two days on).
    await page.getByText("#1", { exact: true }).click();
    const inTwoDays = new Date(Date.now() + 8 * 3600e3 + 2 * 86400e3).toISOString().slice(0, 10);
    await page.getByLabel(/Ready for pickup on/).fill(inTwoDays);
    await page.getByRole("button", { name: "Save date" }).click();
    await expect(page.getByText(/The customer was told/)).toBeVisible();

    await expect(ship).toBeEnabled();
    await ship.click();
    await expect(page.getByText("Ready for pickup", { exact: true })).toBeVisible();
  });

  test("the customer sees it paid and shipped", async ({ page }) => {
    await signIn(page, SEED.customer.email);
    // The account menu counts the updated order and the farmer's update messages.
    // Messages, the cart and My Orders sit side by side; the name menu has Profile and Log out.
    await expect(page.getByRole("link", { name: "Messages, 4 new" })).toBeVisible();
    await expect(page.getByRole("link", { name: "My Orders, 1 new" })).toBeVisible();
    await page.getByRole("button", { name: SEED.customer.name }).click();
    await expect(page.getByRole("menu").getByRole("menuitem")).toHaveText(["Profile", "Log out"]);

    await page.goto("/customer/orders");
    await expect(page.getByText("Ready for pickup", { exact: true })).toBeVisible();
    await expect(page.getByText("Updated", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /Order #1/ }).click();
    await expect(page.getByText(/confirmed your GCash payment/)).toBeVisible();
    await expect(page.getByText(/Ready for pickup on \w{3}, \w{3} \d+/)).toBeVisible();

    // Accepted, paid, dated and shipped each arrived as an "Order update" in the chat.
    await page.goto(`/customer/messages/${await farmerId(page)}`);
    // The open chat (the conversation list beside it shows the last message too).
    const chat = page.locator("section");
    await expect(chat.getByText("Order update")).toHaveCount(4);
    await expect(chat.getByText(/Order #1 should be ready for pickup on/)).toBeVisible();
    await expect(chat.getByText("Order #1 is ready for pickup.")).toBeVisible();
  });

  test("the customer marks it received and prints the receipt", async ({ page }) => {
    await signInBySession(page, SEED.customer.email);
    await page.goto("/customer/orders");
    // Shown without opening the order.
    await page.getByRole("button", { name: "Order Received" }).click();
    await page.getByRole("button", { name: "Yes, I have it" }).click();
    await expect(page.getByText("Picked up", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Order Received" })).toHaveCount(0);

    await page.goto("/orders/1/receipt");
    await expect(page.getByRole("heading", { name: "Order receipt" })).toBeVisible();
    await expect(page.getByText("Completed", { exact: true })).toBeVisible();
    const receipt = page.locator("article");
    await expect(receipt.getByText(SEED.customer.name)).toBeVisible();
    await expect(receipt.getByText(SEED.product)).toBeVisible();
    await expect(page.getByRole("button", { name: "Print receipt" })).toBeVisible();
  });

  test("a receipt is only for the order's customer, its farmer and staff", async ({ page }) => {
    await signInBySession(page, SEED.farmerNoGcash.email);
    const res = await page.goto("/orders/1/receipt");
    expect(res?.status()).toBe(404);
  });
});

test.describe.serial("Checkout limits", () => {
  test("GCash is unavailable for a farmer without it, and delivery is refused outside the area", async ({ page }) => {
    await signIn(page, SEED.customer.email);
    await addToCart(page, SEED.productNoGcash);
    await saveLocation(page, 13.1391, 123.7438, "Rizal St., Legazpi City"); // outside the area

    await page.goto("/cart");
    await expect(page.getByText("GCash is unavailable: this farmer hasn't set up GCash.")).toBeVisible();
    await expect(page.getByLabel("Payment Method").locator('option[value="gcash"]')).toBeDisabled();

    await page.getByRole("button", { name: "Delivery", exact: true }).click();
    await expect(page.getByText("This spot is outside the area")).toBeVisible();
    await expect(page.getByRole("button", { name: "Place Order" })).toBeDisabled();
  });

  test("a delivery below the farmer's minimum asks for more or Pickup; pickup has no minimum", async ({ page }) => {
    await signInBySession(page, SEED.customer.email); // password logins are rate-limited per address
    await page.goto("/products");
    await page.getByRole("link", { name: SEED.product }).first().click();
    await expect(page.getByText("Delivers orders of ₱300.00 or more")).toBeVisible();
    await addToCart(page, SEED.product); // 0.25 kg at ₱80: ₱20
    await saveLocation(page, 13.3594, 123.7311, "12 Rizal St., Brgy. Quinale");

    await page.goto("/cart");
    const prompt = page.getByRole("alert").filter({ hasText: "delivers orders of" });
    await expect(prompt).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Place Order" })).toBeEnabled();

    await page.getByRole("button", { name: "Delivery", exact: true }).click();
    await expect(prompt).toHaveText(/Mario Santos delivers orders of ₱300\.00 or more\. Add ₱280\.00 more, or choose Pickup\./);
    await expect(page.getByRole("button", { name: "Place Order" })).toBeDisabled();

    await prompt.getByRole("button", { name: "Choose Pickup" }).click();
    await expect(prompt).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Place Order" })).toBeEnabled();
  });

  test("delivery inside the area goes through and shows the town", async ({ page }) => {
    await signIn(page, SEED.customer.email);
    // Each test has a fresh browser, and the cart lives in the browser.
    await addToCart(page, SEED.productNoGcash);
    await saveLocation(page, 13.3594, 123.7311, "12 Rizal St., Brgy. Quinale");

    await page.goto("/cart");
    await page.getByRole("button", { name: "Delivery", exact: true }).click();
    await expect(page.getByText("12 Rizal St., Brgy. Quinale")).toBeVisible();
    await page.getByRole("button", { name: "Place Order" }).click();

    await expect(page).toHaveURL(/\/customer\/orders/);
    // Newest first.
    await page.getByRole("button", { name: /Order #\d+/ }).first().click();
    await expect(page.getByText("Delivery, Tabaco City")).toBeVisible();
  });

  test("products from two farmers wait in two carts, each placed on its own", async ({ page }) => {
    await signInBySession(page, SEED.customer.email);
    await addToCart(page, SEED.product);
    await addToCart(page, SEED.productNoGcash);

    await page.goto("/cart");
    const tabs = page.getByRole("tab");
    await expect(tabs).toHaveCount(2);
    await expect(tabs.nth(0)).toContainText(`Cart 1${SEED.farmer.name} (1)`);
    await expect(tabs.nth(1)).toContainText(`Cart 2${SEED.farmerNoGcash.name} (1)`);

    // The second cart holds only that farmer's product, and is ordered alone.
    await tabs.nth(1).click();
    await expect(page.getByText(`From ${SEED.farmerNoGcash.name}`)).toBeVisible();
    await expect(page.getByText(SEED.product)).toHaveCount(0);
    await page.getByRole("button", { name: "Place Order" }).click();

    // The other farmer's cart stays, ready to check out next.
    await expect(page.getByText(new RegExp(`Order #\\d+ from ${SEED.farmerNoGcash.name} was placed`))).toBeVisible();
    await expect(tabs).toHaveCount(1);
    await expect(tabs.first()).toContainText(SEED.farmer.name);
    await expect(page.getByText(`From ${SEED.farmer.name}`)).toBeVisible();
  });

  test("Buy Now opens that farmer's cart", async ({ page }) => {
    await signInBySession(page, SEED.customer.email);
    await addToCart(page, SEED.product);
    await page.goto("/products");
    await page.getByRole("link", { name: SEED.productNoGcash }).first().click();
    await page.getByRole("button", { name: "Buy Now" }).click();
    await page.getByRole("dialog", { name: `Choose how much ${SEED.productNoGcash}` }).getByRole("button", { name: "Buy", exact: true }).click();
    await expect(page).toHaveURL(/\/cart\?farmer=\d+/);
    await expect(page.getByRole("tab", { selected: true })).toContainText(SEED.farmerNoGcash.name);
  });
});
