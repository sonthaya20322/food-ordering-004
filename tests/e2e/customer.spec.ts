import { expect, test, type Page } from "@playwright/test";
import { countOrdersNamed, setAvailable, withDb } from "./db";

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
  await expect(page.getByTestId("my-order")).toContainText(await page.evaluate(() => JSON.parse(localStorage.getItem("fo004_orders") ?? "[]")[0]?.orderNo ?? "none"));
  await noHorizontalOverflow(page);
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

// ---------- round 3: several orders, handover, eat-in/takeaway, receipt, calling ----------

const setStatus = (token: string, status: string) =>
  withDb((c) => c.query("UPDATE order_004_tb SET status = ?, completed_at = IF(? = 'Completed', UTC_TIMESTAMP(3), completed_at) WHERE tracking_token = ?", [status, status, token]));

async function apiOrder(page: Page, name: string) {
  const menu = await (await page.request.get("/api/menu")).json();
  const tea = menu.foods.find((f: { name: string }) => f.name === "ชาเย็น");
  const r = await page.request.post("/api/orders", { data: { customerName: name, items: [{ foodId: tea.id, qty: 1 }], idempotencyKey: crypto.randomUUID() } });
  expect(r.status()).toBe(201);
  return (await r.json()) as { orderNo: string; trackingToken: string };
}

/** Orders placed from this phone: the same list the checkout writes after each order. */
async function rememberOnThisPhone(page: Page, orders: { orderNo: string; trackingToken: string }[]) {
  await page.evaluate((list) => {
    localStorage.setItem("fo004_orders", JSON.stringify(list.map((o) => ({ token: o.trackingToken, orderNo: o.orderNo, placedAt: new Date().toISOString() }))));
  }, orders);
}

test("three orders from one phone are all followed on the menu; a handed-over one drops off", async ({ page }) => {
  await page.goto("/");
  const orders = [await apiOrder(page, uniqueName("หนึ่ง")), await apiOrder(page, uniqueName("สอง")), await apiOrder(page, uniqueName("สาม"))];
  await rememberOnThisPhone(page, orders);
  await setStatus(orders[1].trackingToken, "Ready");
  await page.reload();
  const mine = page.getByTestId("my-order");
  await expect(mine).toHaveCount(3);
  await expect(mine.first()).toContainText(orders[1].orderNo); // ready first
  await expect(mine.first()).toContainText("มารับที่หน้าร้านได้เลย");
  await noHorizontalOverflow(page); // long names are cut short, never widen the page

  await setStatus(orders[1].trackingToken, "Completed");
  await expect(mine).toHaveCount(2, { timeout: 15_000 });
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("fo004_orders") ?? "[]").map((o: { token: string }) => o.token));
  expect(kept).not.toContain(orders[1].trackingToken);
  expect(kept).toHaveLength(2);
});

test("when the shop hands the food over, the tracking page thanks the customer and returns to the menu", async ({ page }) => {
  await page.goto("/");
  const o = await apiOrder(page, uniqueName("รับแล้ว"));
  await rememberOnThisPhone(page, [o]);
  await page.goto(`/order/${o.trackingToken}`);
  await expect(page.getByTestId("order-no")).toHaveText(o.orderNo);
  await setStatus(o.trackingToken, "Completed");
  await expect(page.getByTestId("leaving")).toContainText("กลับหน้าเมนูใน", { timeout: 15_000 });
  await page.waitForURL((u) => u.pathname === "/", { timeout: 15_000 });
  await expect(page.getByTestId("food-card").first()).toBeVisible();
  await expect(page.getByTestId("my-order")).toHaveCount(0);
});

test("a customer who wants the receipt can stay on the page", async ({ page }) => {
  await page.goto("/");
  const o = await apiOrder(page, uniqueName("ใบเสร็จ"));
  await rememberOnThisPhone(page, [o]);
  await page.goto(`/order/${o.trackingToken}`);
  await setStatus(o.trackingToken, "Completed");
  await page.getByRole("button", { name: "อยู่ดูใบเสร็จ" }).click({ timeout: 15_000 });
  await page.waitForTimeout(6_500); // longer than the countdown: still here
  expect(new URL(page.url()).pathname).toBe(`/order/${o.trackingToken}`);
  await expect(page.getByTestId("receipt")).toContainText(o.orderNo);
});

test("takeaway chosen at checkout reaches the shop, the receipt and the calling strip", async ({ page }) => {
  const name = uniqueName("กลับบ้าน");
  await page.goto("/");
  await addToCart(page, /ใส่ ข้าวกะเพรา/);
  await goCheckoutByLink(page);
  await expect(page.getByRole("radio", { name: "ทานที่ร้าน" })).toBeChecked(); // default
  await page.getByText("กลับบ้าน", { exact: true }).click();
  await expect(page.getByRole("radio", { name: "กลับบ้าน" })).toBeChecked();
  await page.getByLabel("ชื่อสำหรับเรียกรับอาหาร").fill(name);
  await page.getByRole("button", { name: "ยืนยันสั่งอาหาร" }).click();
  await page.waitForURL(/\/order\/[A-Za-z0-9_-]{43}$/);
  const token = page.url().split("/").pop()!;
  const [[row]] = await withDb((c) => c.query<import("mysql2/promise").RowDataPacket[]>("SELECT order_type, order_no FROM order_004_tb WHERE tracking_token = ?", [token]));
  expect(row.order_type).toBe("Takeaway");

  const receipt = page.getByTestId("receipt");
  await expect(receipt).toContainText("ครัวตามสั่ง");
  await expect(receipt).toContainText(name);
  await expect(receipt).toContainText("กลับบ้าน");
  await expect(receipt).toContainText("ข้าวกะเพรา");
  await expect(receipt).toContainText("60 บาท");
  await expect(page.getByTestId("order-type")).toContainText("กลับบ้าน");

  // ready: the calling strip on the customer's own phone shows their number and name
  await setStatus(token, "Ready");
  const calling = page.getByTestId("calling");
  await expect(calling).toContainText(row.order_no, { timeout: 15_000 });
  await expect(calling).toContainText(name);
});
