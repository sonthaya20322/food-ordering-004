import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { RowDataPacket } from "mysql2/promise";
import { formatBaht } from "../../src/domain/money";
import { withDb } from "./db";

const USER = process.env.VENDOR_USERNAME!;
const PASS = process.env.VENDOR_PASSWORD!;
const TOP_LIMIT = 10;

type Sales = {
  date: string; today: string; orderCount: number; completedCount: number; salesSatang: number; openCount: number; openSatang: number;
  topItems: { foodId: number; foodName: string; qty: number; amountSatang: number }[];
  hourly: { hour: number; orders: number }[];
};

async function foodId(slug: string): Promise<number> {
  return withDb(async (c) => {
    const [[r]] = await c.query<RowDataPacket[]>("SELECT id FROM food_004_tb WHERE slug = ?", [slug]);
    return Number(r.id);
  });
}

async function placeOrder(request: APIRequestContext, items: { slug: string; qty: number }[]) {
  const name = `ยอด${test.info().project.name.replace(/[^a-z]/g, "").slice(-6)}${Date.now() % 100000}`;
  const body = { customerName: name, items: await Promise.all(items.map(async (i) => ({ foodId: await foodId(i.slug), qty: i.qty }))), idempotencyKey: randomUUID() };
  const r = await request.post("/api/orders", { data: body });
  expect(r.status()).toBe(201);
  const o = (await r.json()) as { trackingToken: string; totalSatang: number };
  const id = await withDb(async (c) => {
    const [[row]] = await c.query<RowDataPacket[]>("SELECT id FROM order_004_tb WHERE tracking_token = ?", [o.trackingToken]);
    return Number(row.id);
  });
  return { id, totalSatang: o.totalSatang };
}

async function login(page: Page) {
  await page.goto("/vendor/login");
  await page.getByLabel("ชื่อผู้ใช้").fill(USER);
  await page.getByLabel("รหัสผ่าน").fill(PASS);
  await page.getByRole("button", { name: "เข้าสู่ระบบ" }).click();
  await page.waitForURL(/\/vendor$/);
}

async function sales(page: Page, date?: string): Promise<Sales> {
  const r = await page.request.get(`/api/vendor/sales${date ? `?date=${date}` : ""}`);
  expect(r.status()).toBe(200);
  return r.json();
}

const bangkokHour = () => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", hour12: false }).format(new Date()));

test.describe.configure({ mode: "serial" });

test("sales page and API are vendor-only", async ({ page, request }) => {
  await page.goto("/vendor/sales");
  await expect(page).toHaveURL(/\/vendor\/login$/);
  const r = await request.get("/api/vendor/sales");
  expect(r.status()).toBe(401);
  expect((await r.json()).error.code).toBe("UNAUTHENTICATED");
});

test("S1-S4 today's sales: orders, collected sales, not-yet-collected, top dishes and orders per hour", async ({ page, request }) => {
  await login(page);
  // Other specs share the test DB, so measure the change this test makes on top of what is already there.
  const before = await sales(page);
  const kaprao = await foodId("kaprao");

  // collected: kaprao 60 x2 + thai-tea 35 x1 = 155 baht
  const a = await placeOrder(request, [{ slug: "kaprao", qty: 2 }, { slug: "thai-tea", qty: 1 }]);
  expect(a.totalSatang).toBe(15500);
  for (const expectedStatus of ["Pending", "Preparing", "Ready"]) {
    expect((await page.request.post(`/api/vendor/orders/${a.id}/advance`, { data: { expectedStatus } })).status()).toBe(200);
  }
  // not collected yet: water 10 x2 = 20 baht, left Ready
  const b = await placeOrder(request, [{ slug: "water", qty: 2 }]);
  expect(b.totalSatang).toBe(2000);
  for (const expectedStatus of ["Pending", "Preparing"]) {
    expect((await page.request.post(`/api/vendor/orders/${b.id}/advance`, { data: { expectedStatus } })).status()).toBe(200);
  }

  const after = await sales(page);
  expect(after.orderCount).toBe(before.orderCount + 2);
  expect(after.completedCount).toBe(before.completedCount + 1);
  expect(after.salesSatang).toBe(before.salesSatang + 15500);
  expect(after.openCount).toBe(before.openCount + 1);
  expect(after.openSatang).toBe(before.openSatang + 2000);
  const kBefore = before.topItems.find((i) => i.foodId === kaprao);
  const kAfter = after.topItems.find((i) => i.foodId === kaprao);
  expect(kAfter).toBeDefined();
  if (kBefore || before.topItems.length < TOP_LIMIT) {
    expect(kAfter!.qty).toBe((kBefore?.qty ?? 0) + 2);
    expect(kAfter!.amountSatang).toBe((kBefore?.amountSatang ?? 0) + 12000);
  }
  // the water order is not collected yet, so it adds nothing to the top dishes
  const water = await foodId("water");
  const wAfter = after.topItems.find((i) => i.foodId === water);
  if (wAfter) expect(wAfter.qty).toBe(before.topItems.find((i) => i.foodId === water)?.qty);
  expect(after.hourly.reduce((n, h) => n + h.orders, 0)).toBe(after.orderCount);

  // the vendor reaches the page from the nav (icon only on phones, the link keeps its name)
  await page.getByRole("link", { name: "ยอดขาย" }).click();
  await expect(page).toHaveURL(/\/vendor\/sales$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ยอดขายวันนี้");
  await expect(page.getByRole("link", { name: "ยอดขาย" })).toHaveAttribute("aria-current", "page");

  // the page shows exactly the server's numbers, formatted as baht
  await expect(page.getByTestId("sales-total")).toHaveText(formatBaht(after.salesSatang));
  await expect(page.getByTestId("order-count")).toHaveText(`${after.orderCount} ออเดอร์`);
  await expect(page.getByTestId("completed-count")).toHaveText(`${after.completedCount} ออเดอร์`);
  await expect(page.getByTestId("open-total")).toHaveText(formatBaht(after.openSatang));
  await expect(page.getByTestId("open-count")).toHaveText(`(${after.openCount} ออเดอร์)`);

  // top dishes: same order as the server, kaprao with its quantity and amount
  await expect(page.getByTestId("top-item")).toHaveCount(after.topItems.length);
  await expect(page.getByTestId("top-item").first()).toHaveAttribute("data-food-id", String(after.topItems[0].foodId));
  const row = page.locator(`[data-testid="top-item"][data-food-id="${kaprao}"]`);
  await expect(row.getByTestId("top-qty")).toHaveText(String(kAfter!.qty));
  await expect(row.getByTestId("top-amount")).toHaveText(formatBaht(kAfter!.amountSatang));
  await expect(row).toContainText("ข้าวกะเพรา");

  // orders per hour: one bar per hour in the range; this hour holds the orders just placed
  await expect(page.getByTestId("hour-bar")).toHaveCount(after.hourly.length);
  const hour = bangkokHour();
  const now = after.hourly.find((h) => h.hour === hour);
  if (now) {
    // (skipped only if the clock ticked over the hour between the API call and here)
    const bar = page.locator(`[data-testid="hour-bar"][data-hour="${hour}"]`);
    await expect(bar).toHaveAttribute("data-orders", String(now.orders));
    expect(now.orders).toBeGreaterThanOrEqual(2);
    await bar.focus();
    await expect(bar.locator("span[aria-hidden]").last()).toBeVisible(); // value read-out on focus/hover
    await expect(bar).toContainText(`${now.orders} ออเดอร์`);
  }
  // the table view carries every value too
  await page.getByText("ดูเป็นตาราง").click();
  await expect(page.getByRole("region", { name: "ออเดอร์ต่อชั่วโมง" }).locator("tbody tr")).toHaveCount(after.hourly.length);
});

test("S5 date picker: today max, 30 days back min, a quiet past day shows the empty state, bad dates refused", async ({ page }) => {
  await login(page);
  await page.goto("/vendor/sales");
  const input = page.getByLabel("เลือกวันที่");
  await expect(input).toBeVisible();
  const today = await input.inputValue();
  expect(await input.getAttribute("max")).toBe(today);
  const min = await input.getAttribute("min");
  expect((Date.parse(today) - Date.parse(min!)) / 86_400_000).toBe(30);

  // a day no test writes to
  const quiet = new Date(Date.parse(today) - 25 * 86_400_000).toISOString().slice(0, 10);
  expect((await sales(page, quiet)).orderCount).toBe(0);
  await input.fill(quiet);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("ยอดขายวันที่");
  await expect(page.getByTestId("sales-empty")).toContainText("ไม่มีออเดอร์");
  await page.getByRole("button", { name: "กลับวันนี้" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ยอดขายวันนี้");

  // the server enforces the same rules as the order board, whatever the picker allows
  const tomorrow = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
  const old = new Date(Date.parse(today) - 31 * 86_400_000).toISOString().slice(0, 10);
  for (const [d, code] of [[tomorrow, "DATE_FUTURE"], [old, "DATE_TOO_OLD"], ["2026-02-31", "DATE_FORMAT"], ["1' OR 1=1", "DATE_FORMAT"]]) {
    const r = await page.request.get(`/api/vendor/sales?date=${encodeURIComponent(d)}`);
    expect(r.status(), d).toBe(400);
    const body = await r.json();
    expect(body.error.code).toBe(code);
    expect(JSON.stringify(body)).not.toMatch(/ER_|SQL|mysql/i);
  }
});
