import { expect, test, type Page } from "@playwright/test";
import { countOrdersNamed, setAvailable } from "./db";

// Unique per project so desktop and mobile runs never collide in the shared test DB.
const uniqueName = (p: string) => `${p}${test.info().project.name.replace(/[^a-z]/g, "").slice(-6)}${Date.now() % 100000}`;

async function addToCart(page: Page, foodName: RegExp) {
  await page.getByRole("button", { name: foodName }).click();
}

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test.afterEach(async () => {
  await setAvailable("tom-yum", true);
  await setAvailable("thai-tea", true);
});

test("A1-A2 menu shows photos and prices, and filters by category", async ({ page }) => {
  await page.goto("/");
  const cards = page.getByTestId("food-card");
  await expect(cards).toHaveCount(12);
  await expect(cards.first().getByRole("img")).toBeVisible();
  await expect(cards.first()).toContainText("บาท");
  await page.getByRole("button", { name: "เครื่องดื่ม/ของหวาน", exact: true }).click();
  await expect(cards).toHaveCount(4);
  await page.getByRole("button", { name: "ต้ม/แกง", exact: true }).click();
  await expect(cards).toHaveCount(2);
  await page.getByRole("button", { name: "ทั้งหมด", exact: true }).click();
  await expect(cards).toHaveCount(12);
  await noHorizontalOverflow(page);
});

test("A3-A9 cart add/increase/decrease/remove, total, name, confirm, queue number, tracking", async ({ page }) => {
  const name = uniqueName("ลูกค้า");
  await page.goto("/");
  await addToCart(page, /ใส่ ข้าวกะเพรา/);
  await addToCart(page, /ใส่ ชาเย็น/);
  await page.getByRole("button", { name: "เพิ่มจำนวน ชาเย็น" }).first().click(); // 2 x thai tea
  await addToCart(page, /ใส่ น้ำเปล่า/);
  await page.getByRole("button", { name: "เอา น้ำเปล่า ออก" }).first().click(); // removed again

  await page.goto("/checkout");
  const lines = page.getByTestId("cart-line");
  await expect(lines).toHaveCount(2);
  // hand-calculated: 60 + 2 x 35 = 130 baht
  await expect(page.getByTestId("cart-total")).toHaveText("130 บาท");
  await page.getByRole("button", { name: "ลดจำนวน ชาเย็น" }).click();
  await expect(page.getByTestId("cart-total")).toHaveText("95 บาท");

  // name is required and validated before anything is sent
  await page.getByRole("button", { name: "ยืนยันสั่งอาหาร" }).click();
  await expect(page.getByText("กรุณากรอกชื่อ")).toBeVisible();
  await page.getByLabel("ชื่อสำหรับเรียกรับอาหาร").fill("<b>x</b>");
  await page.getByRole("button", { name: "ยืนยันสั่งอาหาร" }).click();
  await expect(page.getByText(/ใช้ได้เฉพาะตัวอักษร/)).toBeVisible();

  await page.getByLabel("ชื่อสำหรับเรียกรับอาหาร").fill(name);
  await page.getByRole("button", { name: "ยืนยันสั่งอาหาร" }).click();
  await page.waitForURL(/\/order\/[A-Za-z0-9_-]{43}$/);
  await expect(page.getByTestId("order-no")).toHaveText(/^\d{3}$/);
  await expect(page.getByText(`คุณ${name}`)).toBeVisible();
  await expect(page.getByTestId("order-status")).toContainText("รอทำ");
  await expect(page.getByText("95 บาท").last()).toBeVisible();
  await noHorizontalOverflow(page);

  // cart is emptied, and the home page offers a way back to the order
  await page.goto("/");
  await expect(page.getByText(/ติดตามออเดอร์ล่าสุดของคุณ/)).toBeVisible();
  await expect(page.getByTestId("mobile-cart-bar")).toHaveCount(0);
  expect(await countOrdersNamed(name)).toBe(1);
});

test("double-clicking confirm creates exactly one order", async ({ page }) => {
  const name = uniqueName("กดรัว");
  await page.goto("/");
  await addToCart(page, /ใส่ น้ำมะนาว/);
  await page.goto("/checkout");
  await page.getByLabel("ชื่อสำหรับเรียกรับอาหาร").fill(name);
  await page.getByRole("button", { name: "ยืนยันสั่งอาหาร" }).dblclick();
  await page.waitForURL(/\/order\//);
  expect(await countOrdersNamed(name)).toBe(1);
});

test("sold-out food cannot be added, and a sold-out item already in the cart blocks checkout", async ({ page }) => {
  await setAvailable("tom-yum", false);
  await page.goto("/");
  const card = page.getByTestId("food-card").filter({ hasText: "ต้มยำกุ้ง" });
  await expect(card.getByText("หมดแล้ว")).toBeVisible();
  await expect(card.getByRole("button")).toHaveCount(0);

  await addToCart(page, /ใส่ ชาเย็น/);
  await setAvailable("thai-tea", false); // sells out while the customer is deciding
  await page.goto("/checkout");
  await expect(page.getByRole("alert").filter({ hasText: "หมดแล้ว" })).toContainText("ชาเย็น หมดแล้ว");
  await expect(page.getByRole("button", { name: "ยืนยันสั่งอาหาร" })).toBeDisabled();
  await page.getByRole("button", { name: "เอา ชาเย็น ออก" }).click();
  await expect(page.getByText("ตะกร้ายังว่าง")).toBeVisible();
});

test("an unknown tracking link shows a clear not-found page", async ({ page }) => {
  await page.goto(`/order/${"x".repeat(43)}`);
  await expect(page.getByRole("heading", { name: "ไม่พบออเดอร์นี้" })).toBeVisible();
});

test("a hand-edited cart (unknown item, duplicates, bad quantities) is cleaned and can still be ordered", async ({ page }) => {
  const name = uniqueName("แก้ตะกร้า");
  await page.goto("/");
  const ids = await page.evaluate(async () => (await (await fetch("/api/menu")).json()).foods.map((f: { id: number; slug: string }) => [f.slug, f.id]));
  const id = Object.fromEntries(ids) as Record<string, number>;
  await page.evaluate((cartJson) => localStorage.setItem("fo004_cart", cartJson), JSON.stringify([
    { foodId: id["fried-rice"], qty: 1 }, { foodId: id["fried-rice"], qty: 2 }, // duplicates merge to 3
    { foodId: 999999, qty: 1 }, // no longer on the menu
    { foodId: id["water"], qty: 999 }, // capped at 20
    { foodId: id["thai-tea"], qty: -2 }, { foodId: "1", qty: 1 }, // invalid lines dropped
  ]));
  await page.goto("/checkout");
  await expect(page.getByTestId("cart-line")).toHaveCount(2);
  // hand-calculated: 3 x 55 + 20 x 10 = 365 baht
  await expect(page.getByTestId("cart-total")).toHaveText("365 บาท");
  await page.getByLabel("ชื่อสำหรับเรียกรับอาหาร").fill(name);
  await page.getByRole("button", { name: "ยืนยันสั่งอาหาร" }).click();
  await page.waitForURL(/\/order\//);
  await expect(page.getByTestId("order-no")).toBeVisible();
  expect(await countOrdersNamed(name)).toBe(1);
});

async function goCheckoutByLink(page: Page) {
  // the way a customer gets there: the cart link (a client-side transition, not a fresh load)
  await page.locator('a[href="/checkout"]:visible').first().click();
  await page.waitForURL(/\/checkout$/);
}

test("ordering again in the same tab: the confirm button is ready, not still spinning from the last order", async ({ page }) => {
  const names = [uniqueName("รอบหนึ่ง"), uniqueName("รอบสอง")];
  await page.goto("/");
  for (const name of names) {
    await addToCart(page, /ใส่ ชาเย็น/);
    await goCheckoutByLink(page);
    const confirm = page.getByRole("button", { name: "ยืนยันสั่งอาหาร" });
    await expect(confirm).toBeEnabled();
    await expect(page.getByText("กำลังส่งออเดอร์")).toHaveCount(0);
    await page.getByLabel("ชื่อสำหรับเรียกรับอาหาร").fill(name);
    await confirm.click();
    await page.waitForURL(/\/order\/[A-Za-z0-9_-]{43}$/);
    await page.getByRole("link", { name: /สั่งเพิ่ม/ }).click();
    await page.waitForURL(/\/$/);
  }
  for (const name of names) expect(await countOrdersNamed(name)).toBe(1);
});

test("a confirm that gets no answer gives up with a message, and pressing again places exactly one order", async ({ page }) => {
  const name = uniqueName("เน็ตค้าง");
  await page.clock.install();
  await page.goto("/");
  await addToCart(page, /ใส่ ชาเย็น/);
  await goCheckoutByLink(page);
  // the first attempt never reaches the shop: the connection just hangs
  let hung = 0;
  await page.route("**/api/orders", (route) => {
    if (route.request().method() !== "POST" || hung++ > 0) return route.fallback();
    // never answer
  });
  await page.getByLabel("ชื่อสำหรับเรียกรับอาหาร").fill(name);
  await page.getByRole("button", { name: "ยืนยันสั่งอาหาร" }).click();
  await expect(page.getByText("กำลังส่งออเดอร์")).toBeVisible();
  await page.clock.fastForward(21_000);
  await expect(page.getByText(/ระบบตอบช้า/)).toBeVisible();
  const confirm = page.getByRole("button", { name: "ยืนยันสั่งอาหาร" });
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await page.waitForURL(/\/order\/[A-Za-z0-9_-]{43}$/);
  expect(await countOrdersNamed(name)).toBe(1);
});
