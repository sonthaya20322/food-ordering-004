// Black-box HTTP tests for the sales endpoint against `next start` (production build) + local test DB.
// Run through: node tests/http/run.mjs   (self-contained: shares no helpers with api.test.ts)
import { randomUUID } from "node:crypto";
import mysql, { type RowDataPacket } from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const BASE = process.env.HTTP_BASE!;
const USER = process.env.VENDOR_USERNAME!;
const PASS = process.env.VENDOR_PASSWORD!;

let conn: mysql.Connection;
let foods: { id: number; slug: string }[];
const food = (slug: string) => foods.find((f) => f.slug === slug)!.id;

async function api(path: string, init: RequestInit & { cookie?: string } = {}) {
  const headers = new Headers(init.headers);
  if (init.body) headers.set("content-type", "application/json");
  if (init.cookie) headers.set("cookie", init.cookie);
  if (init.method && init.method !== "GET") headers.set("origin", BASE);
  const res = await fetch(`${BASE}${path}`, { ...init, headers, redirect: "manual" });
  const text = await res.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- black-box JSON
  let body: any = null;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: res.status, body, text, headers: res.headers };
}

const post = (path: string, data: unknown, cookie?: string) => api(path, { method: "POST", body: JSON.stringify(data), cookie });

async function login(): Promise<string> {
  const r = await post("/api/vendor/login", { username: USER, password: PASS });
  expect(r.status).toBe(200);
  return r.headers.get("set-cookie")!.split(";")[0];
}

async function placeOrder(items: { slug: string; qty: number }[]) {
  const r = await post("/api/orders", { customerName: "ยอดขาย HTTP", items: items.map((i) => ({ foodId: food(i.slug), qty: i.qty })), idempotencyKey: randomUUID() });
  expect(r.status).toBe(201);
  const [rows] = await conn.query<RowDataPacket[]>("SELECT id FROM order_004_tb WHERE tracking_token = ?", [r.body.trackingToken]);
  return rows[0].id as number;
}

async function complete(cookie: string, id: number) {
  for (const expectedStatus of ["Pending", "Preparing", "Ready"]) {
    expect((await post(`/api/vendor/orders/${id}/advance`, { expectedStatus }, cookie)).status).toBe(200);
  }
}

beforeAll(async () => {
  conn = await mysql.createConnection({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER,
    password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
  });
  const [rows] = await conn.query<RowDataPacket[]>("SELECT id, slug FROM food_004_tb");
  foods = rows as typeof foods;
});

// Same isolation as api.test.ts (test DB only; files run one at a time).
beforeEach(async () => {
  await conn.query("DELETE FROM order_004_tb");
  await conn.query("DELETE FROM order_counter_004_tb");
  await conn.query("DELETE FROM login_attempt_004_tb");
  await conn.query("UPDATE food_004_tb SET is_available = 1");
});

afterAll(async () => {
  await conn.query("DELETE FROM order_004_tb");
  await conn.query("DELETE FROM login_attempt_004_tb");
  await conn.end();
});

describe("GET /api/vendor/sales", () => {
  it("needs a vendor session: none or a forged cookie → 401", async () => {
    expect((await api("/api/vendor/sales")).status).toBe(401);
    const forged = await api("/api/vendor/sales", { cookie: "fo004_vendor=not-a-real-token" });
    expect([forged.status, forged.body.error.code]).toEqual([401, "UNAUTHENTICATED"]);
  });

  it("date rules match the orders endpoint: future / >30 days / bad format → 400 with the same codes; 30 days back ok", async () => {
    const cookie = await login();
    const ok = await api("/api/vendor/sales", { cookie });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toContain("no-store");
    const today = ok.body.today as string;
    expect(ok.body.date).toBe(today);
    const shift = (d: number) => new Date(Date.parse(`${today}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);
    const cases: [string, string][] = [
      [shift(1), "DATE_FUTURE"],
      [shift(-31), "DATE_TOO_OLD"],
      ["2026-02-31", "DATE_FORMAT"],
      ["today", "DATE_FORMAT"],
      ["2026-12-04' OR 1=1--", "DATE_FORMAT"],
    ];
    for (const [d, code] of cases) {
      const r = await api(`/api/vendor/sales?date=${encodeURIComponent(d)}`, { cookie });
      expect([r.status, r.body.error.code], d).toEqual([400, code]);
      expect(r.text).not.toMatch(/ER_|SQL|at \w+ \(|mysql/i);
    }
    const past = await api(`/api/vendor/sales?date=${shift(-30)}`, { cookie });
    expect([past.status, past.body.date, past.body.orderCount]).toEqual([200, shift(-30), 0]);
  });

  it("counts orders, sums Completed as sales and the rest as not-yet-collected (hand-calculated)", async () => {
    const cookie = await login();
    const empty = await api("/api/vendor/sales", { cookie });
    expect(empty.body).toMatchObject({ orderCount: 0, completedCount: 0, salesSatang: 0, openCount: 0, openSatang: 0, topItems: [], hourly: [] });

    // kaprao 60 x2 + thai-tea 35 x1 = 155 baht → collected
    await complete(cookie, await placeOrder([{ slug: "kaprao", qty: 2 }, { slug: "thai-tea", qty: 1 }]));
    // pad-thai 70 x1 = 70 baht → still Pending
    await placeOrder([{ slug: "pad-thai", qty: 1 }]);

    const r = await api("/api/vendor/sales", { cookie });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ orderCount: 2, completedCount: 1, salesSatang: 15500, openCount: 1, openSatang: 7000 });
    expect(r.body.topItems).toEqual([
      { foodId: food("kaprao"), foodName: "ข้าวกะเพราหมูสับไข่ดาว", qty: 2, amountSatang: 12000 },
      { foodId: food("thai-tea"), foodName: "ชาเย็น", qty: 1, amountSatang: 3500 },
    ]);
    // both orders were just placed: one Bangkok hour (or two if the test straddled the hour)
    const total = (r.body.hourly as { hour: number; orders: number }[]).reduce((n, h) => n + h.orders, 0);
    expect(total).toBe(2);
    const bkkHour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", hour12: false }).format(new Date()));
    expect(r.body.hourly.map((h: { hour: number }) => h.hour)).toContain(bkkHour);
  });
});
