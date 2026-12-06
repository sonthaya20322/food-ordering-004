import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { RowDataPacket } from "mysql2/promise";
import { setAvailable, withDb } from "./db";

const USER = process.env.VENDOR_USERNAME!;
const PASS = process.env.VENDOR_PASSWORD!;
const LABEL = { Pending: "รอทำ", Preparing: "กำลังทำ", Ready: "พร้อมรับ", Completed: "รับแล้ว" } as const;
type Status = keyof typeof LABEL;

const uniqueName = (p: string) => `${p}${test.info().project.name.replace(/[^a-z]/g, "").slice(-6)}${Date.now() % 100000}`;

async function foodId(slug: string): Promise<number> {
  return withDb(async (c) => {
    const [[r]] = await c.query<RowDataPacket[]>("SELECT id FROM food_004_tb WHERE slug = ?", [slug]);
    return Number(r.id);
  });
}

/** A customer order placed through the public API, like a phone at a table would. */
async function placeOrder(request: APIRequestContext, name: string, items: { slug: string; qty: number }[]) {
  const body = { customerName: name, items: await Promise.all(items.map(async (i) => ({ foodId: await foodId(i.slug), qty: i.qty }))), idempotencyKey: randomUUID() };
  const r = await request.post("/api/orders", { data: body });
  expect(r.status()).toBe(201);
  return (await r.json()) as { orderNo: string; trackingToken: string; totalSatang: number };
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
  const tab = page.getByRole("tab", { name: new RegExp(`^${LABEL[s]}`) });
  if (await tab.isVisible()) await tab.click();
}

const cardOf = (page: Page, orderNo: string) => page.locator(`[data-testid="order-card"][data-order-no="${orderNo}"]`);

async function count(page: Page, s: Status) {
  return Number(await page.getByTestId(`count-${s}`).textContent());
}

async function statusInDb(orderNo: string) {
  return withDb(async (c) => {
    const [[r]] = await c.query<RowDataPacket[]>("SELECT id, status FROM order_004_tb WHERE order_no = ? AND order_date = (SELECT MAX(order_date) FROM order_004_tb)", [orderNo]);
    return { id: Number(r.id), status: r.status as Status };
  });
}

test.describe.configure({ mode: "serial" });

test("unauthenticated visitors are sent to login and vendor APIs refuse them", async ({ page, request }) => {
  await page.goto("/vendor");
  await expect(page).toHaveURL(/\/vendor\/login$/);
  await page.goto("/vendor/menu");
  await expect(page).toHaveURL(/\/vendor\/login$/);
  expect((await request.get("/api/vendor/orders")).status()).toBe(401);
  expect((await request.post("/api/vendor/orders/1/advance", { data: { expectedStatus: "Pending" } })).status()).toBe(401);
  expect((await request.patch("/api/vendor/foods/1", { data: { isAvailable: false } })).status()).toBe(401);
});

test("login rejects a wrong password without saying which field was wrong", async ({ page }) => {
  await page.goto("/vendor/login");
  await page.getByLabel("ชื่อผู้ใช้").fill(USER);
  await page.getByLabel("รหัสผ่าน").fill("wrong-password");
  await page.getByRole("button", { name: "เข้าสู่ระบบ" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง" })).toBeVisible();
  await expect(page).toHaveURL(/\/vendor\/login$/);
  await withDb((c) => c.query("DELETE FROM login_attempt_004_tb"));
});

test("B1-B8 board shows the order, counts per status, and advances one step at a time", async ({ page, request }) => {
  const name = uniqueName("ร้าน");
  const o = await placeOrder(request, name, [{ slug: "kaprao", qty: 2 }, { slug: "thai-tea", qty: 1 }]);
  await login(page);

  // B1-B3: number, name, items with quantities, total (hand-calculated 2 x 60 + 35 = 155)
  await showStatus(page, "Pending");
  const card = cardOf(page, o.orderNo);
  await expect(card).toBeVisible();
  await expect(card).toContainText(name);
  await expect(card).toContainText("ข้าวกะเพรา");
  await expect(card).toContainText("× 2");
  await expect(card).toContainText("ชาเย็น");
  await expect(card).toContainText("155 บาท");
  await expect(card.getByTestId("order-age")).toContainText("นาที"); // today's orders show how long they have waited

  // B8: counts come from the server and move with each step
  const before = { Pending: await count(page, "Pending"), Preparing: await count(page, "Preparing"), Ready: await count(page, "Ready"), Completed: await count(page, "Completed") };

  // B4-B7: exactly one forward button per card; there is no way to skip or go back in the UI
  const steps: [Status, string, Status][] = [
    ["Pending", "เริ่มทำ", "Preparing"],
    ["Preparing", "ทำเสร็จ เรียกลูกค้า", "Ready"],
    ["Ready", "ลูกค้ารับแล้ว", "Completed"],
  ];
  for (const [from, label, to] of steps) {
    await showStatus(page, from);
    const c = cardOf(page, o.orderNo);
    await expect(c.getByRole("button")).toHaveCount(1);
    await c.getByRole("button", { name: label }).click();
    await expect(page.getByText(`คิว ${o.orderNo} → ${LABEL[to]}`)).toBeVisible();
    expect((await statusInDb(o.orderNo)).status).toBe(to);
    await showStatus(page, to);
    await expect(cardOf(page, o.orderNo)).toBeVisible();
    if (to === "Ready") {
      // the pickup screen and the customer's phone both show it
      const board = await page.context().newPage();
      await board.goto("/board");
      await expect(board.getByTestId("board-ready")).toContainText(o.orderNo);
      await board.goto(`/order/${o.trackingToken}`);
      await expect(board.getByText("อาหารเสร็จแล้ว").first()).toBeVisible();
      await board.close();
    }
  }
  await expect(cardOf(page, o.orderNo).getByRole("button")).toHaveCount(0); // Completed is final
  await expect.poll(() => count(page, "Completed")).toBe(before.Completed + 1);
  await expect.poll(() => count(page, "Pending")).toBe(before.Pending - 1);

  // the status log has exactly the three forward steps, in order
  const log = await withDb(async (c) => {
    const [rows] = await c.query<RowDataPacket[]>(
      "SELECT from_status, to_status FROM order_status_log_004_tb WHERE order_id = ? ORDER BY id",
      [(await statusInDb(o.orderNo)).id],
    );
    return rows.map((r) => `${r.from_status ?? "-"}>${r.to_status}`);
  });
  expect(log.slice(-3)).toEqual(["Pending>Preparing", "Preparing>Ready", "Ready>Completed"]);
});

test("skipping or reversing a status through the API is refused (attacker with a valid session)", async ({ page, request }) => {
  const o = await placeOrder(request, uniqueName("ข้าม"), [{ slug: "water", qty: 1 }]);
  await login(page);
  const { id } = await statusInDb(o.orderNo);
  const adv = (body: unknown) => page.request.post(`/api/vendor/orders/${id}/advance`, { data: body });

  // claim it is already Preparing to jump straight to Ready
  let r = await adv({ expectedStatus: "Preparing" });
  expect(r.status()).toBe(409);
  expect((await r.json()).error.currentStatus).toBe("Pending");
  // ask for a target status directly: the extra field is ignored, it still moves one step only
  r = await adv({ expectedStatus: "Pending", status: "Completed", to: "Completed" });
  expect(r.status()).toBe(200);
  expect((await r.json()).status).toBe("Preparing");
  // going back to Pending is impossible
  r = await adv({ expectedStatus: "Pending" });
  expect(r.status()).toBe(409);
  // invalid status values and ids
  expect((await adv({ expectedStatus: "Cancelled" })).status()).toBe(400);
  expect((await page.request.post(`/api/vendor/orders/abc/advance`, { data: { expectedStatus: "Pending" } })).status()).toBe(404);
  // finish it, then nothing more is allowed
  expect((await adv({ expectedStatus: "Preparing" })).status()).toBe(200);
  expect((await adv({ expectedStatus: "Ready" })).status()).toBe(200);
  r = await adv({ expectedStatus: "Completed" });
  expect(r.status()).toBe(409);
  expect((await r.json()).error.code).toBe("FINISHED");
  expect((await statusInDb(o.orderNo)).status).toBe("Completed");
});

test("two tabs pressing the same step: one wins, the other is told and refreshed", async ({ page, request }) => {
  const o = await placeOrder(request, uniqueName("สองแท็บ"), [{ slug: "lime-drink", qty: 1 }]);
  await login(page);
  const tab2 = await page.context().newPage();
  await tab2.setViewportSize(page.viewportSize()!);
  await tab2.goto("/vendor");
  for (const p of [page, tab2]) {
    await showStatus(p, "Pending");
    await expect(cardOf(p, o.orderNo).getByRole("button", { name: "เริ่มทำ" })).toBeVisible();
  }
  await cardOf(page, o.orderNo).getByRole("button", { name: "เริ่มทำ" }).click();
  await expect(page.getByText(`คิว ${o.orderNo} → กำลังทำ`)).toBeVisible();
  // tab 2 still shows the stale card if the 4s poll has not run yet; either way it must not advance twice
  const stale = cardOf(tab2, o.orderNo).getByRole("button", { name: "เริ่มทำ" });
  if (await stale.isVisible()) {
    await stale.click();
    await expect(tab2.getByText(/ถูกเปลี่ยนสถานะไปแล้ว|กำลังทำ/).first()).toBeVisible();
  }
  expect((await statusInDb(o.orderNo)).status).toBe("Preparing");
  const steps = await withDb(async (c) => {
    const [[r]] = await c.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM order_status_log_004_tb WHERE order_id = ? AND to_status = 'Preparing'", [(await statusInDb(o.orderNo)).id]);
    return Number(r.n);
  });
  expect(steps).toBe(1);
  await tab2.close();
});

test("date picker: today is the max, 30 days back is the min, past days are read-only, bad dates refused", async ({ page, request }) => {
  await login(page);
  const input = page.getByLabel("เลือกวันที่");
  const today = await input.inputValue();
  expect(await input.getAttribute("max")).toBe(today);
  const min = await input.getAttribute("min");
  const days = (Date.parse(today) - Date.parse(min!)) / 86_400_000;
  expect(days).toBe(30);

  // server enforces the same rules no matter what the picker allows
  const tomorrow = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
  const old = new Date(Date.parse(today) - 31 * 86_400_000).toISOString().slice(0, 10);
  for (const [d, code] of [[tomorrow, "DATE_FUTURE"], [old, "DATE_TOO_OLD"], ["2026-02-31", "DATE_FORMAT"], ["1' OR 1=1", "DATE_FORMAT"]]) {
    const r = await page.request.get(`/api/vendor/orders?date=${encodeURIComponent(d)}`);
    expect(r.status(), d).toBe(400);
    expect((await r.json()).error.code).toBe(code);
  }

  // an unfinished order left over from yesterday (unique seq per project so runs never collide)
  const yesterday = new Date(Date.parse(today) - 86_400_000).toISOString().slice(0, 10);
  const seq = test.info().project.name.startsWith("desktop") ? 901 : 902;
  const orderNo = String(seq);
  const staleId = await withDb(async (c) => {
    await c.query("DELETE FROM order_004_tb WHERE order_date = ? AND queue_seq = ?", [yesterday, seq]);
    const [r] = await c.query<import("mysql2/promise").ResultSetHeader>(
      `INSERT INTO order_004_tb (order_date, queue_seq, order_no, customer_name, total_satang, status, tracking_token, idempotency_key)
       VALUES (?, ?, ?, 'ค้างเมื่อวาน', 1000, 'Pending', ?, ?)`,
      [yesterday, seq, orderNo, randomUUID().replace(/-/g, "").padEnd(43, "x"), randomUUID()],
    );
    return r.insertId;
  });
  const fresh = await placeOrder(request, uniqueName("วันนี้"), [{ slug: "thai-tea", qty: 1 }]);
  try {
    // today: it shows in the "left over" section and can still be worked on
    await page.reload();
    const staleSection = page.getByRole("region", { name: /ค้างจากวันก่อน/ });
    await expect(staleSection.locator(`[data-order-no="${orderNo}"]`).getByRole("button", { name: "เริ่มทำ" })).toBeVisible();
    // it carries its date, so "001" from yesterday cannot be mistaken for today's "001"
    const [, mm, dd] = yesterday.split("-").map(Number);
    const months = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
    await expect(staleSection.locator(`[data-order-no="${orderNo}"] [data-testid="order-date"]`)).toHaveText(`${dd} ${months[mm - 1]}`);
    // and no minutes timer: a day-old order would read thousands of minutes
    await expect(staleSection.locator(`[data-order-no="${orderNo}"] [data-testid="order-age"]`)).toHaveCount(0);
    // today's own cards carry no date
    const todayCard = page.locator(`[data-testid="col-Pending"] [data-order-no="${fresh.orderNo}"]`);
    await expect(todayCard).toBeAttached();
    await expect(todayCard.getByTestId("order-date")).toHaveCount(0);

    // that past day opens read-only: the order is listed but has no action button
    await input.fill(yesterday);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(yesterday);
    await expect(page.getByText("ดูย้อนหลังอย่างเดียว")).toBeVisible();
    await showStatus(page, "Pending");
    await expect(cardOf(page, orderNo)).toBeVisible();
    await expect(page.locator('[data-testid="order-card"] button')).toHaveCount(0);
    await page.getByRole("button", { name: "กลับวันนี้" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("ออเดอร์วันนี้");
  } finally {
    await withDb((c) => c.query("DELETE FROM order_004_tb WHERE id = ?", [staleId]));
  }
});

test("sold-out toggle: customers can no longer order it, existing orders untouched", async ({ page, request }) => {
  await login(page);
  try {
    await page.goto("/vendor/menu");
    const toggle = page.getByRole("switch", { name: "ต้มยำกุ้ง มีขาย" });
    await expect(toggle).toBeChecked();
    const flip = async (to: boolean) => {
      const res = page.waitForResponse((r) => r.request().method() === "PATCH" && r.url().includes("/api/vendor/foods/"));
      await page.getByTestId("menu-row").filter({ hasText: "ต้มยำกุ้ง" }).locator("label").click();
      expect((await res).status()).toBe(200);
      await (to ? expect(toggle).toBeChecked() : expect(toggle).not.toBeChecked());
    };
    await flip(false);

    const customer = await page.context().browser()!.newPage();
    await customer.goto(`${test.info().project.use.baseURL}/`);
    await expect(customer.getByTestId("food-card").filter({ hasText: "ต้มยำกุ้ง" })).toContainText("หมด");
    await customer.close();

    const r = await request.post("/api/orders", {
      data: { customerName: uniqueName("หมด"), items: [{ foodId: await foodId("tom-yum"), qty: 1 }], idempotencyKey: randomUUID() },
    });
    expect(r.status()).toBe(409);
    expect((await r.json()).error.code).toBe("UNAVAILABLE");

    await flip(true);
  } finally {
    await setAvailable("tom-yum", true);
  }
});

// Owner 2026-12-06: the pickup screen calls people by the name they typed (it used to show numbers only).
test("pickup board shows the queue number with the customer's name, never what they ordered or paid", async ({ page, request }) => {
  const name = uniqueName("เรียก");
  const o = await placeOrder(request, name, [{ slug: "water", qty: 1 }]);
  await login(page);
  const { id } = await statusInDb(o.orderNo);
  expect((await page.request.post(`/api/vendor/orders/${id}/advance`, { data: { expectedStatus: "Pending" } })).status()).toBe(200);
  await page.goto("/board");
  const entry = page.getByTestId("board-preparing").locator(`[data-order-no="${o.orderNo}"]`);
  await expect(entry).toContainText(o.orderNo);
  await expect(entry).toContainText(name);
  await expect(page.locator("body")).not.toContainText("บาท");
  await expect(page.locator("body")).not.toContainText("น้ำเปล่า");
  const api = await (await request.get("/api/board")).text();
  expect(api).not.toContain(o.trackingToken);
});

test("QR poster links to the menu and logout ends the session", async ({ page }) => {
  await login(page);
  await page.goto("/vendor/qr");
  // opened from this computer, a QR would point at an address customers' phones cannot open:
  // no QR and no print button at all, only the explanation (the public site is proven by tests/live/qr-scan.mjs)
  await expect(page.getByRole("alert").filter({ hasText: "มือถือลูกค้าเปิดไม่ได้" })).toContainText("127.0.0.1:3300");
  await expect(page.getByTestId("qr-image")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "พิมพ์ป้าย QR แปะโต๊ะ" })).toHaveCount(0);
  // log out from another vendor page, so "back" returns to the QR page (which has no data call of its own)
  await page.getByRole("link", { name: "เมนูหมด" }).click();
  await expect(page).toHaveURL(/\/vendor\/menu$/);
  await page.getByRole("button", { name: "ออกจากระบบ" }).click();
  await expect(page).toHaveURL(/\/vendor\/login$/);
  expect((await page.request.get("/api/vendor/orders")).status()).toBe(401);
  // the back button must not bring vendor screens back
  await page.goBack();
  await expect(page).toHaveURL(/\/vendor\/login$/);
});

test("login locks after 5 wrong passwords, even for the right password", async ({ page }) => {
  try {
    await page.goto("/vendor/login");
    for (let i = 0; i < 5; i++) {
      await page.getByLabel("ชื่อผู้ใช้").fill(USER);
      await page.getByLabel("รหัสผ่าน").fill(`wrong-${i}`);
      const res = page.waitForResponse((r) => r.url().endsWith("/api/vendor/login"));
      await page.getByRole("button", { name: "เข้าสู่ระบบ" }).click();
      expect((await res).status()).toBe(401);
      await expect(page.getByRole("alert").filter({ hasText: "ไม่ถูกต้อง" })).toBeVisible();
    }
    await page.getByLabel("รหัสผ่าน").fill(PASS);
    await page.getByRole("button", { name: "เข้าสู่ระบบ" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "รอ 15 นาที" })).toBeVisible();
    await expect(page).toHaveURL(/\/vendor\/login$/);
  } finally {
    await withDb((c) => c.query("DELETE FROM login_attempt_004_tb"));
  }
});

test("presentation mode: one tap signs in as the shop, the other opens the customer menu", async ({ page, request }) => {
  // playwright.config.ts starts the server with DEMO_QUICK_LOGIN=1 (HTTP tests prove it is off by default)
  await page.goto("/vendor/login");
  const demo = page.getByRole("region", { name: "โหมดนำเสนอ" });
  await expect(demo).toBeVisible();
  // the normal form is still there
  await expect(page.getByLabel("ชื่อผู้ใช้")).toBeVisible();
  await expect(page.getByLabel("รหัสผ่าน")).toBeVisible();

  await demo.getByRole("link", { name: "ไปหน้าลูกค้า" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("food-card").first()).toBeVisible();

  await page.goto("/vendor/login");
  await page.getByRole("region", { name: "โหมดนำเสนอ" }).getByRole("button", { name: "เข้าเป็นร้านค้า" }).click();
  await page.waitForURL(/\/vendor$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ออเดอร์วันนี้");
  expect((await page.request.get("/api/vendor/me")).status()).toBe(200);

  // another site cannot use it to sign a visitor in
  const evil = await request.post("/api/vendor/demo-login", { data: {}, headers: { origin: "https://evil.example" } });
  expect(evil.status()).toBe(403);
});
