import { expect, test, type Page } from "@playwright/test";
import { accounts, adminLogin } from "./helpers";

test.describe.configure({ mode: "serial" });

/** A shopper sends an order request; the order number is read from the address (the tracking page is rate-limited in a long run). */
async function placeRequestOrder(page: Page): Promise<string> {
  await page.goto("/products/sample-polo-shirt");
  const colours = page.locator('label:has(input[name="color"])');
  if (await colours.count()) await colours.first().click();
  await page.locator('label:has(input[name="size"]):not(:has(input:disabled))').first().click();
  await page.getByRole("button", { name: "Add to Bag" }).click();
  await page.getByRole("link", { name: "Checkout" }).click();
  await page.waitForURL("**/checkout");
  await page.fill("#name", "Slip Parent");
  await page.fill("#email", "slip.parent@example.com");
  const student = page.locator("#student-name-0");
  if (await student.count()) {
    await student.fill("Slip Student");
    await page.fill("#student-grade-0", "7D");
  }
  const request = page.getByRole("radio", { name: /send an order request/i });
  if (await request.count()) await request.check();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: /submit order request/i }).click();
  await page.waitForURL(/\/track\//);
  return decodeURIComponent(new URL(page.url()).pathname.split("/").pop() ?? "");
}

const slip = (page: Page, number: string) => page.getByRole("region", { name: `Order slip ${number}` });

test.describe("order slips", () => {
  let number = "";

  test("an order's slip shows who, what, and that money is owed", async ({ page }) => {
    number = await placeRequestOrder(page);
    await adminLogin(page);
    await page.goto(`/admin/orders?q=${encodeURIComponent(number)}`);
    const row = page.locator("tbody tr", { hasText: number });
    await row.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(row.getByText("Confirmed", { exact: true })).toBeVisible();
    await row.getByRole("link", { name: number }).click();
    await page.getByRole("link", { name: "Print order slip" }).click();
    await page.waitForURL(/\/admin\/orders\/[0-9a-f-]{36}\/slip$/);
    const s = slip(page, number);
    await expect(s.getByText("Slip Parent")).toBeVisible();
    await expect(s.getByText("Slip Student")).toBeVisible();
    await expect(s.getByText("(7D)")).toBeVisible();
    await expect(s.getByRole("cell", { name: "Sample Polo Shirt" })).toBeVisible();
    await expect(s.getByText(/^COLLECT \$.* AT PICKUP$/)).toBeVisible();
    for (const t of ["Packed", "Handed over", "Initials"]) await expect(s.getByText(t, { exact: false }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Print this slip" })).toBeVisible();
  });

  test("once the money is recorded at the pickup desk, the slip says PAID", async ({ page }) => {
    await adminLogin(page);
    await page.goto(`/admin/pickup?q=${encodeURIComponent(number)}`);
    await page.getByRole("article", { name: `Order ${number}` }).getByRole("button", { name: /^Record \$.* received$/ }).click();
    await expect(page.getByText(`Payment recorded for ${number}`)).toBeVisible();
    await page.goto(`/admin/orders?q=${encodeURIComponent(number)}`);
    await page.locator("tbody tr", { hasText: number }).getByRole("link", { name: number }).click();
    await page.getByRole("link", { name: "Print order slip" }).click();
    const s = slip(page, number);
    await expect(s.getByText("PAID", { exact: true })).toBeVisible();
    await expect(s.getByText(/COLLECT/)).toHaveCount(0);
  });

  test("printing hides the admin screen and keeps only the slip", async ({ page }) => {
    await adminLogin(page);
    await page.goto(`/admin/orders?q=${encodeURIComponent(number)}`);
    await page.locator("tbody tr", { hasText: number }).getByRole("link", { name: number }).click();
    await page.getByRole("link", { name: "Print order slip" }).click();
    await expect(slip(page, number)).toBeVisible();
    await page.emulateMedia({ media: "print" });
    await expect(slip(page, number)).toBeVisible();
    await expect(page.locator("aside")).toBeHidden();
    await expect(page.locator("header").first()).toBeHidden();
    await expect(page.getByRole("button", { name: "Print this slip" })).toBeHidden();
  });

  test("the slips page prints a group of orders, and can be narrowed", async ({ page }) => {
    await adminLogin(page);
    await page.goto("/admin/orders");
    await page.getByRole("link", { name: "Print slips" }).click();
    await page.waitForURL("**/admin/orders/slips");
    await expect(page.getByRole("heading", { name: "Order slips", level: 1 })).toBeVisible();
    await expect(slip(page, number)).toBeVisible();
    await expect(page.getByRole("button", { name: /^Print \d+ slips?$/ })).toBeVisible();
    // This order is confirmed, not ready, so it is in the "Confirmed" group and not the "Ready" one.
    await page.selectOption("#scope", "ready");
    await page.getByRole("button", { name: "Show" }).click();
    await page.waitForURL(/scope=ready/);
    await expect(slip(page, number)).toHaveCount(0);
    await page.selectOption("#scope", "confirmed");
    await page.getByRole("button", { name: "Show" }).click();
    await page.waitForURL(/scope=confirmed/);
    await expect(slip(page, number)).toBeVisible();
  });

  test("the packing list links to the slips for the same group", async ({ page }) => {
    await adminLogin(page);
    await page.goto("/admin/orders/packing-list?scope=confirmed");
    await page.getByRole("link", { name: "Print order slips" }).click();
    await page.waitForURL(/\/admin\/orders\/slips\?scope=confirmed/);
    await expect(slip(page, number)).toBeVisible();
  });

  test("Staff can print slips; a made-up order is not found", async ({ browser, page }) => {
    const ctx = await browser.newContext();
    const staff = await ctx.newPage();
    await adminLogin(staff, accounts.staff);
    await staff.goto("/admin/orders/slips");
    await expect(staff.getByRole("heading", { name: "Order slips", level: 1 })).toBeVisible();
    await ctx.close();
    await adminLogin(page);
    const res = await page.goto("/admin/orders/00000000-0000-4000-8000-000000000000/slip");
    expect(res?.status()).toBe(404);
  });
});
