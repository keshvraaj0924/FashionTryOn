import { test, expect } from "@playwright/test";
test("camera, switching and cleanup", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 850 });
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(button("Violet Varsity")).toBeVisible();
  await page.waitForTimeout(700);
  await page.screenshot({ path: "test-results/studio.png" });
  await button("Start camera").click();
  await expect(page.locator("[data-meter=rust]")).toBeVisible();
  await button("Try Violet Varsity").click();
  await button("Cloud Rib Tee").click();
  await button("Cherry Knit").click();
  await expect(page.locator("canvas")).toBeVisible();
  await expect(button("Cherry Knit")).toHaveAttribute("aria-pressed", "true");
  await button("End session").click();
  await expect(page.locator("canvas")).toHaveCount(0);
  expect(
    await page
      .locator("video")
      .evaluate((v) => (v as HTMLVideoElement).srcObject),
  ).toBeNull();
});
test("portrait kiosk and permission denial", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Denied", "NotAllowedError");
    };
  });
  await page.goto("/kiosk");
  await expect(page.getByText("In-store mirror")).toBeVisible();
  await page.getByText("Save", { exact: false }).first().waitFor();
  await page.waitForTimeout(600);
  await page.screenshot({ path: "test-results/mobile.png" });
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
  await page.getByText("Start camera").click();
  await expect(page.getByText(/Camera denied/)).toBeVisible();
});
test("retailer can change visibility", async ({ page }) => {
  await page.goto("/admin");
  await page.getByLabel("Retailer token").fill("test-local-only");
  await page.getByText("Sign in").click();
  await page.getByText("Visible", { exact: true }).last().click();
  await page.getByText("Hidden", { exact: true }).click();
  await expect(page.getByText("Visible", { exact: true })).toHaveCount(8);
});

test("timeout, retry and expired access clear the preview", async ({
  page,
}) => {
  await page.route(
    "**/api/v1/select",
    (route) => route.fulfill({ status: 504 }),
    { times: 1 },
  );
  await page.goto("/");
  await page.getByText("Start camera").click();
  await page.getByText("Try Violet Varsity").click();
  await expect(page.getByText("Request timed out.")).toBeVisible();
  await page.getByText("Retry").click();
  await expect(page.locator("canvas")).toBeVisible();
  await page.route("**/api/v1/select", (route) =>
    route.fulfill({ status: 410 }),
  );
  await page.getByText("Cherry Knit").click();
  await expect(page.getByText("Session expired.")).toBeVisible();
  await expect(page.locator("video")).toBeHidden();
});

test("3D shop, bag, mobile and fitting handoff", async ({ page }) => {
  await page.goto("/shop");
  await expect(page.locator(".sculpt canvas")).toBeVisible();
  await page.waitForTimeout(1100);
  await page.screenshot({ path: "test-results/shop.png" });
  await page.getByLabel("Next", { exact: true }).click();
  await page.getByText("Add to bag").click();
  await expect(page.getByText(/Subtotal/)).toContainText("$32.00");
  await page.getByLabel("Close bag").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: "test-results/phone.png" });
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
  await page.getByText("Try on", { exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Cloud Rib Tee", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
});
test("dress lifecycle", async ({ page }) => {
  await page.goto("/admin");
  await page.getByLabel("Retailer token").fill("test-local-only");
  await page.getByText("Sign in").click();
  await page.getByText("New garment").click();
  await page.locator("input[type=file]").setInputFiles("public/1.webp");
  await page.getByLabel("Product name").fill("Garden dress");
  await page.getByLabel("Price in USD").fill("47");
  await page.getByText("Save garment").click();
  await page
    .locator(".row")
    .filter({ hasText: "Garden dress" })
    .getByText("Edit")
    .click();
  await page.getByLabel("Product name").fill("Tulip dress");
  await page.getByText("Save garment").click();
  await page
    .locator(".row")
    .filter({ hasText: "Tulip dress" })
    .getByText("Edit")
    .click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByText("Delete garment").click();
  await expect(page.getByText("New garment")).toBeVisible();
  await expect(page.locator(".row")).toHaveCount(8);
});
