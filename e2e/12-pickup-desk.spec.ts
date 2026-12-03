import { expect, test, type Page } from "@playwright/test";
import { accounts, adminLogin } from "./helpers";

test.describe.configure({ mode: "serial" });

/** A shopper sends an order request; the order number is read from the address (the tracking page is rate-limited in a long run). */
async function placeRequestOrder(page: Page, parent: string): Promise<string> {
  await page.goto("/products/sample-polo-shirt");
  const colours = page.locator('label:has(input[name="color"])');
  if (await colours.count()) await colours.first().click();
  await page.locator('label:has(input[name="size"]):not(:has(input:disabled))').first().click();
  await page.getByRole("button", { name: "Add to Bag" }).click();
  await page.getByRole("link", { name: "Checkout" }).click();
  await page.waitForURL("**/checkout");
  await page.fill("#name", parent);
  await page.fill("#email", "desk.parent@example.com");
  const student = page.locator("#student-name-0");
  if (await student.count()) {
    await student.fill("Desk Student");
    await page.fill("#student-grade-0", "6C");
  }
  const request = page.getByRole("radio", { name: /send an order request/i });
  if (await request.count()) await request.check();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: /submit order request/i }).click();
  await page.waitForURL(/\/track\//);
  return decodeURIComponent(new URL(page.url()).pathname.split("/").pop() ?? "");
}

/** Accept the request and mark it ready, from the Orders list. */
async function confirmAndMarkReady(page: Page, number: string) {
  await page.goto(`/admin/orders?q=${encodeURIComponent(number)}`);
  const row = page.locator("tbody tr", { hasText: number });
  await row.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(row.getByText("Confirmed", { exact: true })).toBeVisible();
  await row.getByRole("button", { name: "Mark ready" }).click();
  await expect(row.getByText("Ready", { exact: true })).toBeVisible();
}

const find = async (page: Page, q: string) => {
  await page.goto("/admin/pickup");
  await page.fill("#pickup-q", q);
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await page.waitForURL(/pickup\?q=/);
};
const card = (page: Page, number: string) => page.getByRole("article", { name: `Order ${number}` });

test.describe("pickup desk", () => {
  let number = "";

  test("a ready order is found by number, shows what to hand over and what is owed", async ({ page }) => {
    number = await placeRequestOrder(page, "Desk Parent");
    await adminLogin(page);
    await confirmAndMarkReady(page, number);
    await find(page, number);
    const c = card(page, number);
    await expect(c.getByText("Ready for pickup")).toBeVisible();
    await expect(c.getByText("Sample Polo Shirt")).toBeVisible();
    await expect(c.getByText("Desk Student")).toBeVisible();
    await expect(c.getByText(/Not paid online: collect \$/)).toBeVisible();
    // Other ways to find it.
    await find(page, "Desk Parent");
    await expect(card(page, number)).toBeVisible();
    await find(page, "6C");
    await expect(card(page, number)).toBeVisible();
  });

  test("the empty search lists what is ready for pickup", async ({ page }) => {
    await adminLogin(page);
    await page.goto("/admin/pickup");
    await expect(page.getByRole("heading", { name: /^Ready for pickup/ })).toBeVisible();
    await expect(card(page, number)).toBeVisible();
  });

  test("recording the money taken at the desk clears the amount due", async ({ page }) => {
    await adminLogin(page);
    await find(page, number);
    const c = card(page, number);
    await c.getByRole("button", { name: /^Record \$.* received$/ }).click();
    // The confirmation is on the desk itself (the button that was pressed is gone once the order is paid).
    await expect(page.getByText(`Payment recorded for ${number}`)).toBeVisible();
    await expect(card(page, number).getByText(/Not paid online/)).toHaveCount(0);
    await expect(card(page, number).getByText(/^Paid/)).toBeVisible();
  });

  test("handing over takes two taps, can be cancelled, then shows the order as already handed over", async ({ page }) => {
    await adminLogin(page);
    await find(page, number);
    const c = card(page, number);
    await c.getByRole("button", { name: /^Hand over/ }).click();
    await expect(c.getByRole("button", { name: /^Yes, hand over/ })).toBeVisible();
    await c.getByRole("button", { name: "Cancel" }).click();
    await expect(c.getByRole("button", { name: /^Hand over/ })).toBeVisible();
    await c.getByRole("button", { name: /^Hand over/ }).click();
    await c.getByRole("button", { name: /^Yes, hand over/ }).click();
    await expect(page.getByText(`Handed over: ${number}`)).toBeVisible();
    // Searching again: it is marked as collected and cannot be handed over a second time.
    await find(page, number);
    await expect(card(page, number).getByText("Already handed over").first()).toBeVisible();
    await expect(card(page, number).getByRole("button", { name: /Hand over/ })).toHaveCount(0);
    // The order itself is completed.
    await page.goto(`/admin/orders?q=${encodeURIComponent(number)}`);
    await expect(page.locator("tbody tr", { hasText: number }).getByText("Completed", { exact: true })).toBeVisible();
  });

  test("an order that hasn't been confirmed cannot be handed over", async ({ page }) => {
    const pending = await placeRequestOrder(page, "Unconfirmed Parent");
    await adminLogin(page);
    await find(page, pending);
    const c = card(page, pending);
    await expect(c.getByText("Not confirmed yet").first()).toBeVisible();
    await expect(c.getByRole("button", { name: /Hand over/ })).toHaveCount(0);
  });

  test("a search with no match says so plainly", async ({ page }) => {
    await adminLogin(page);
    await find(page, "zzzz-nobody-here");
    await expect(page.getByText("No orders found for “zzzz-nobody-here”")).toBeVisible();
  });

  test("staff can use the desk, from the menu", async ({ browser }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await adminLogin(page, accounts.staff);
    await page.goto("/admin");
    await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Pickup desk", exact: true }).click();
    await page.waitForURL("**/admin/pickup");
    await expect(page.getByRole("heading", { name: "Pickup desk", level: 1 })).toBeVisible();
    await ctx.close();
  });
});
