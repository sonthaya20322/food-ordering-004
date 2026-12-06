import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { RowDataPacket } from "mysql2/promise";
import { withDb } from "./db";

// The vendor board on a busy day: search, the short handed-over list, the call panel, columns that stay on screen.
const USER = process.env.VENDOR_USERNAME!;
const PASS = process.env.VENDOR_PASSWORD!;
const LABEL = { Pending: "รอทำ", Preparing: "กำลังทำ", Ready: "พร้อมรับ", Completed: "รับแล้ว" } as const;
type Status = keyof typeof LABEL;
const FLOW: Status[] = ["Pending", "Preparing", "Ready", "Completed"];

const uniqueName = (p: string) => `${p}${test.info().project.name.replace(/[^a-z]/g, "").slice(-6)}${Date.now() % 100000}`;

const foodIds = new Map<string, number>();
async function foodId(slug: string): Promise<number> {
  if (!foodIds.has(slug)) {
    foodIds.set(slug, await withDb(async (c) => {
      const [[r]] = await c.query<RowDataPacket[]>("SELECT id FROM food_004_tb WHERE slug = ?", [slug]);
      return Number(r.id);
    }));
  }
  return foodIds.get(slug)!;
}

type Placed = { orderNo: string; trackingToken: string; name: string };

/** A customer order placed through the public API, like a phone at a table would. */
async function placeOrder(request: APIRequestContext, name: string, slug = "water"): Promise<Placed> {
  const r = await request.post("/api/orders", { data: { customerName: name, items: [{ foodId: await foodId(slug), qty: 1 }], idempotencyKey: randomUUID() } });
  expect(r.status()).toBe(201);
  return { ...((await r.json()) as { orderNo: string; trackingToken: string }), name };
}

async function login(page: Page) {
  await page.goto("/vendor/login");
  await page.getByLabel("ชื่อผู้ใช้").fill(USER);
  await page.getByLabel("รหัสผ่าน").fill(PASS);
  await page.getByRole("button", { name: "เข้าสู่ระบบ" }).click();
  await page.waitForURL(/\/vendor$/);
}

/** On mobile the board shows one status per tab; on desktop all columns are visible. */
async function showStatus(page: Page, s: Status) {
  await page.getByTestId(`col-${s}`).waitFor({ state: "attached" }); // the board has loaded
  const tab = page.getByRole("tab", { name: new RegExp(`^${LABEL[s]}`) });
  if (await tab.isVisible()) await tab.click();
}

const cardOf = (page: Page, orderNo: string) => page.locator(`[data-testid="order-card"][data-order-no="${orderNo}"]`);

async function dbOrder(o: Placed) {
  return withDb(async (c) => {
    const [[r]] = await c.query<RowDataPacket[]>("SELECT id, status FROM order_004_tb WHERE tracking_token = ?", [o.trackingToken]);
    return { id: Number(r.id), status: r.status as Status };
  });
}

/** Move an order forward one real step at a time with the signed-in vendor's session, as the buttons do. */
async function advanceTo(page: Page, o: Placed, to: Status) {
  const { id, status: start } = await dbOrder(o);
  let status = start;
  while (FLOW.indexOf(status) < FLOW.indexOf(to)) {
    const r = await page.request.post(`/api/vendor/orders/${id}/advance`, { data: { expectedStatus: status } });
    expect(r.status()).toBe(200);
    status = (await r.json()).status;
  }
}

test.describe.configure({ mode: "serial" });

test("search finds an order by name or queue number, whatever its status", async ({ page, request }) => {
  const a = await placeOrder(request, uniqueName("หาเจอ"));
  const b = await placeOrder(request, uniqueName("ไม่ตรง"));
  await login(page);
  try {
    const search = page.getByLabel("ค้นหาเลขคิวหรือชื่อ");
    await search.fill(a.name);
    await showStatus(page, "Pending");
    await expect(cardOf(page, a.orderNo)).toBeVisible();
    await expect(cardOf(page, b.orderNo)).toHaveCount(0);
    await expect(page.locator('[data-testid="col-Pending"] [data-testid="order-card"]')).toHaveCount(1);
    // the server counts are untouched by the search
    expect(Number(await page.getByTestId("count-Pending").textContent())).toBeGreaterThanOrEqual(2);

    // the same search still finds it after it moved on to another status
    await advanceTo(page, a, "Preparing");
    await page.reload();
    await search.fill(a.name);
    await expect(page.locator(`[data-testid="col-Preparing"] [data-order-no="${a.orderNo}"]`)).toBeAttached();
    await showStatus(page, "Preparing");
    await expect(cardOf(page, a.orderNo)).toBeVisible();

    // by queue number
    await search.fill(a.orderNo);
    await expect(cardOf(page, a.orderNo)).toBeVisible();

    // clearing brings every order back and returns to the search box
    await page.getByRole("button", { name: "ล้างคำค้น" }).click();
    await expect(search).toHaveValue("");
    await expect(search).toBeFocused();
    await showStatus(page, "Pending");
    await expect(cardOf(page, b.orderNo)).toBeVisible();
  } finally {
    await advanceTo(page, a, "Completed");
    await advanceTo(page, b, "Completed");
  }
});

test("handed-over orders are a short list: newest on top, 20 at a time, no buttons", async ({ page, request }) => {
  test.setTimeout(120_000);
  const base = uniqueName("รับครบ");
  await login(page);
  const seeded: Placed[] = [];
  for (let i = 1; i <= 21; i++) seeded.push(await placeOrder(request, `${base} ${i}`));
  for (const o of seeded) await advanceTo(page, o, "Completed"); // completed in order: the last one is the newest
  await page.reload();
  await showStatus(page, "Completed");

  const rows = page.locator('[data-testid="col-Completed"] [data-testid="order-card"]');
  await expect(rows).toHaveCount(20);
  const newest = seeded[seeded.length - 1];
  await expect(rows.first()).toHaveAttribute("data-order-no", newest.orderNo);
  await expect(rows.first()).toContainText(newest.name);
  await expect(rows.first()).toContainText("บาท");
  await expect(rows.first()).toContainText(/รับ \d{2}:\d{2}/);
  await expect(rows.locator("button")).toHaveCount(0);
  expect(Number(await page.getByTestId("count-Completed").textContent())).toBeGreaterThanOrEqual(21);
  // the 21st newest is not drawn until asked for
  await expect(cardOf(page, seeded[0].orderNo)).toHaveCount(0);

  await page.getByRole("button", { name: /^แสดงเพิ่ม/ }).click();
  await expect.poll(() => rows.count()).toBeGreaterThan(20);
  await expect(cardOf(page, seeded[0].orderNo)).toBeVisible();
  await expect(rows.locator("button")).toHaveCount(0);
});

test("call panel lists each ready order by number and name, and hands it over in one tap", async ({ page, request }) => {
  const o = await placeOrder(request, uniqueName("เรียก"));
  await login(page);
  await advanceTo(page, o, "Ready");
  await page.reload();

  const panel = page.getByRole("region", { name: /^เรียกลูกค้ามารับ/ });
  const entry = panel.getByTestId("call-entry").filter({ hasText: o.name });
  await expect(entry).toBeVisible();
  await expect(entry).toContainText(o.orderNo);
  await expect(entry.getByRole("button")).toHaveCount(1);
  // the panel is not a second ticket: the order's card stays the only one with its number
  await expect(panel.getByTestId("order-card")).toHaveCount(0);
  await expect(cardOf(page, o.orderNo)).toHaveCount(1);

  // the queue screen opens in the same tab, as a plain link
  const tv = panel.getByRole("link", { name: "เปิดจอเรียกคิวบนทีวี" });
  await expect(tv).toHaveAttribute("href", "/board");
  expect(await tv.getAttribute("target")).toBeNull();

  await entry.getByRole("button", { name: /^ลูกค้ารับแล้ว/ }).click();
  await expect(page.getByText(`คิว ${o.orderNo} → ${LABEL.Completed}`)).toBeVisible();
  expect((await dbOrder(o)).status).toBe("Completed");
  await expect(entry).toHaveCount(0);
  await showStatus(page, "Completed");
  await expect(cardOf(page, o.orderNo)).toBeVisible();
  await expect(cardOf(page, o.orderNo).getByRole("button")).toHaveCount(0);
});

test("desktop columns never grow past the screen and keep the oldest order on top", async ({ page, request }) => {
  test.skip(!test.info().project.name.startsWith("desktop"), "columns sit side by side on desktop only");
  const base = uniqueName("ยาว");
  const placed: Placed[] = [];
  for (let i = 1; i <= 6; i++) placed.push(await placeOrder(request, `${base} ${i}`, "kaprao"));
  await login(page);
  try {
    const viewport = page.viewportSize()!;
    for (const s of FLOW) {
      const box = await page.getByTestId(`col-${s}`).boundingBox();
      expect(box, s).not.toBeNull();
      expect(box!.height, s).toBeLessThanOrEqual(viewport.height);
    }
    // six tickets do not fit: the Pending column scrolls inside itself
    const scroller = page.getByTestId("col-Pending").locator(":scope > div");
    expect(await scroller.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    // first in, first on the rail
    const nos = await page.locator('[data-testid="col-Pending"] [data-testid="order-card"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-order-no")));
    const ours = nos.filter((n) => placed.some((p) => p.orderNo === n));
    expect(ours).toEqual(placed.map((p) => p.orderNo));
  } finally {
    for (const o of placed) await advanceTo(page, o, "Completed");
  }
});
