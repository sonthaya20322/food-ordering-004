// Black-box HTTP tests against `next start` (production build) + local test DB.
// Run through: node tests/http/run.mjs
import { randomUUID } from "node:crypto";
import { SignJWT } from "jose";
import mysql, { type RowDataPacket } from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const BASE = process.env.HTTP_BASE!;
const SAME_ORIGIN = BASE;
const EVIL_ORIGIN = "https://evil.example";
const USER = process.env.VENDOR_USERNAME!;
const PASS = process.env.VENDOR_PASSWORD!;

let conn: mysql.Connection;
let foods: { id: number; slug: string }[];
const food = (slug: string) => foods.find((f) => f.slug === slug)!.id;

async function api(path: string, init: RequestInit & { cookie?: string; origin?: string | null } = {}) {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  if (init.cookie) headers.set("cookie", init.cookie);
  if (init.origin !== null && init.method && init.method !== "GET") headers.set("origin", init.origin ?? SAME_ORIGIN);
  const res = await fetch(`${BASE}${path}`, { ...init, headers, redirect: "manual" });
  const text = await res.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- black-box JSON
  let body: any = null;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: res.status, body, text, headers: res.headers };
}

const post = (path: string, data: unknown, extra: { cookie?: string; origin?: string | null } = {}) =>
  api(path, { method: "POST", body: JSON.stringify(data), ...extra });

const newOrderBody = (items = [{ foodId: food("water"), qty: 1 }], name = "ลูกค้า HTTP") => ({
  customerName: name, items, idempotencyKey: randomUUID(),
});

async function login(): Promise<string> {
  const r = await post("/api/vendor/login", { username: USER, password: PASS });
  expect(r.status).toBe(200);
  return r.headers.get("set-cookie")!.split(";")[0];
}

async function orderIdByToken(token: string) {
  const [rows] = await conn.query<RowDataPacket[]>("SELECT id FROM order_004_tb WHERE tracking_token = ?", [token]);
  return rows[0].id as number;
}

beforeAll(async () => {
  conn = await mysql.createConnection({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306), user: process.env.DB_USER,
    password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
  });
  const [rows] = await conn.query<RowDataPacket[]>("SELECT id, slug FROM food_004_tb");
  foods = rows as typeof foods;
});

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

describe("public endpoints", () => {
  it("menu: 12 foods, no-store, security headers", async () => {
    const r = await api("/api/menu");
    expect(r.status).toBe(200);
    expect(r.body.foods).toHaveLength(12);
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect(r.headers.get("x-frame-options")).toBe("DENY");
    expect(r.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(r.headers.get("x-powered-by")).toBeNull();
  });

  it("checkout ignores client price/total/status and charges the DB price (pad-thai 70 x2 = 140 baht)", async () => {
    const r = await post("/api/orders", {
      ...newOrderBody([{ foodId: food("pad-thai"), qty: 2, price: 1 } as never]),
      totalSatang: 1, status: "Completed",
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ orderNo: "001", totalSatang: 14000, replay: false });
    const t = await api(`/api/orders/track/${r.body.trackingToken}`);
    expect(t.body.status).toBe("Pending");
  });

  it("same idempotency key → 200 replay with the same order", async () => {
    const body = newOrderBody();
    const a = await post("/api/orders", body);
    const b = await post("/api/orders", body);
    expect([a.status, b.status]).toEqual([201, 200]);
    expect(b.body.trackingToken).toBe(a.body.trackingToken);
  });

  it.each([
    ["not JSON content-type", () => api("/api/orders", { method: "POST", body: "x=1", headers: { "content-type": "application/x-www-form-urlencoded" } }), 415],
    ["broken JSON", () => api("/api/orders", { method: "POST", body: "{bad" }), 400],
    ["oversized body", () => api("/api/orders", { method: "POST", body: JSON.stringify({ pad: "x".repeat(20_000) }) }), 413],
    ["cross-site origin", () => post("/api/orders", newOrderBody(), { origin: EVIL_ORIGIN }), 403],
  ])("checkout rejects %s", async (_l, call, status) => {
    expect((await call()).status).toBe(status);
  });

  it("checkout validation returns per-field Thai messages", async () => {
    const r = await post("/api/orders", { customerName: "", items: [{ foodId: food("water"), qty: 0 }], idempotencyKey: "x" });
    expect(r.status).toBe(400);
    expect(Object.keys(r.body.error.fields).sort()).toEqual(["customerName", "idempotencyKey", "items.0.qty"]);
  });

  it("sold-out food → 409 with the food id", async () => {
    await conn.query("UPDATE food_004_tb SET is_available = 0 WHERE id = ?", [food("tom-yum")]);
    const r = await post("/api/orders", newOrderBody([{ foodId: food("tom-yum"), qty: 1 }]));
    expect(r.status).toBe(409);
    expect(r.body.error.foodIds).toEqual([food("tom-yum")]);
  });

  it("tracking: malformed and unknown tokens look the same (404); SQL-ish input is harmless", async () => {
    for (const t of ["abc", "A".repeat(43), "' OR 1=1 --", "..%2F..%2Fetc"]) {
      const r = await api(`/api/orders/track/${encodeURIComponent(t)}`);
      expect(r.status).toBe(404);
      expect(r.body.error.code).toBe("NOT_FOUND");
    }
  });

  it("board shows the queue number and the name to call, never items, totals or the tracking token", async () => {
    const a = await post("/api/orders", newOrderBody(undefined, "ชื่อเรียกคิว"));
    await conn.query("UPDATE order_004_tb SET status = 'Ready' WHERE tracking_token = ?", [a.body.trackingToken]);
    const r = await api("/api/board");
    expect(r.body).toEqual({ preparing: [], ready: [{ orderNo: "001", name: "ชื่อเรียกคิว", orderType: "DineIn" }] });
    expect(r.text).not.toContain(a.body.trackingToken);
    expect(r.text).not.toMatch(/total|Satang|items|foodName/i);
  });

  it("my orders: one request for every order this phone follows; only known tokens; status only", async () => {
    const a = await post("/api/orders", newOrderBody(undefined, "ใบแรก"));
    const b = await post("/api/orders", { ...newOrderBody(undefined, "ใบสอง"), orderType: "Takeaway" });
    const r = await api(`/api/orders/mine?t=${a.body.trackingToken},${"q".repeat(43)},${b.body.trackingToken}`);
    expect(r.status).toBe(200);
    expect(r.body.orders.map((o: { orderNo: string; status: string }) => [o.orderNo, o.status])).toEqual([["001", "Pending"], ["002", "Pending"]]);
    expect(r.text).not.toMatch(/total|Satang|items|foodName/i);
  });

  it.each([
    ["no tokens", ""],
    ["11 tokens", Array.from({ length: 11 }, (_, i) => `${String(i).padStart(2, "0")}${"a".repeat(41)}`).join(",")],
    ["a repeated token", `${"a".repeat(43)},${"a".repeat(43)}`],
    ["SQL-ish input", encodeURIComponent("' OR 1=1 --")],
  ])("my orders rejects %s (400)", async (_l, q) => {
    const r = await api(`/api/orders/mine?t=${q}`);
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe("BAD_TOKENS");
  });

  it("checkout refuses an order type that is not dine-in or takeaway", async () => {
    const r = await post("/api/orders", { ...newOrderBody(), orderType: "Delivery" });
    expect(r.status).toBe(400);
    expect(Object.keys(r.body.error.fields)).toEqual(["orderType"]);
  });
});


describe("vendor auth", () => {
  it.each([
    ["GET", "/api/vendor/orders"],
    ["GET", "/api/vendor/me"],
    ["POST", "/api/vendor/orders/1/advance"],
    ["PATCH", "/api/vendor/foods/1"],
  ])("%s %s without a session → 401", async (method, path) => {
    const r = await api(path, { method, body: method === "GET" ? undefined : JSON.stringify({ expectedStatus: "Pending", isAvailable: false }) });
    expect(r.status).toBe(401);
  });

  it("forged sessions are rejected (wrong secret, alg=none, garbage)", async () => {
    const wrong = await new SignJWT({ username: USER }).setProtectedHeader({ alg: "HS256" }).setSubject("1")
      .setAudience("food004-vendor").setExpirationTime("1h").sign(new TextEncoder().encode("x".repeat(40)));
    const none = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${Buffer.from(`{"sub":"1","username":"${USER}","aud":"food004-vendor"}`).toString("base64url")}.`;
    for (const tok of [wrong, none, "garbage"]) {
      expect((await api("/api/vendor/me", { cookie: `fo004_vendor=${tok}` })).status).toBe(401);
    }
  });

  it("a live session id inside an unsigned or re-signed token is still rejected (signature is checked, not just the DB row)", async () => {
    const real = (await login()).split("=")[1];
    const claims = JSON.parse(Buffer.from(real.split(".")[1], "base64url").toString());
    const tampered = { ...claims, username: "attacker" };
    const none = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${Buffer.from(JSON.stringify(tampered)).toString("base64url")}.`;
    const resigned = await new SignJWT(tampered).setProtectedHeader({ alg: "HS256" }).sign(new TextEncoder().encode("y".repeat(40)));
    const swapped = `${real.split(".")[0]}.${Buffer.from(JSON.stringify(tampered)).toString("base64url")}.${real.split(".")[2]}`;
    expect((await api("/api/vendor/me", { cookie: `fo004_vendor=${real}` })).status).toBe(200);
    for (const tok of [none, resigned, swapped]) {
      expect((await api("/api/vendor/me", { cookie: `fo004_vendor=${tok}` })).status).toBe(401);
    }
  });

  it("login: wrong password 401, right password sets an HttpOnly SameSite cookie", async () => {
    expect((await post("/api/vendor/login", { username: USER, password: "nope" })).status).toBe(401);
    const r = await post("/api/vendor/login", { username: USER, password: PASS });
    expect(r.status).toBe(200);
    const sc = r.headers.get("set-cookie") ?? "";
    expect(sc).toMatch(/HttpOnly/i);
    expect(sc).toMatch(/SameSite=lax/i);
    expect(sc).toMatch(/Secure/i);
  });

  it("login from another site is refused", async () => {
    expect((await post("/api/vendor/login", { username: USER, password: PASS }, { origin: EVIL_ORIGIN })).status).toBe(403);
  });

  it("5 wrong passwords lock the account even for the right password (429)", async () => {
    for (let i = 0; i < 5; i++) await post("/api/vendor/login", { username: USER, password: `bad${i}` });
    const r = await post("/api/vendor/login", { username: USER, password: PASS });
    expect(r.status).toBe(429);
  });

  it("logout clears the cookie", async () => {
    const cookie = await login();
    const r = await post("/api/vendor/logout", {}, { cookie });
    expect(r.headers.get("set-cookie")).toMatch(/fo004_vendor=;|Max-Age=0|Expires=Thu, 01 Jan 1970/i);
  });

  it("presentation quick login is OFF by default: not advertised, and the endpoint does not exist", async () => {
    const info = await api("/api/vendor/demo-login");
    expect(info.body).toEqual({ enabled: false });
    const r = await post("/api/vendor/demo-login", {});
    expect(r.status).toBe(404);
    expect(r.headers.get("set-cookie")).toBeNull();
  });

  it("logout revokes the session on the server: a saved copy of the cookie stops working", async () => {
    const cookie = await login();
    const other = await login(); // a second device stays logged in
    expect((await api("/api/vendor/orders", { cookie })).status).toBe(200);
    await post("/api/vendor/logout", {}, { cookie });
    expect((await api("/api/vendor/orders", { cookie })).status).toBe(401);
    expect((await api("/api/vendor/me", { cookie })).status).toBe(401);
    expect((await api("/api/vendor/orders", { cookie: other })).status).toBe(200);
  });
});

describe("vendor orders + workflow over HTTP", () => {
  it("dashboard date rules: today ok, future / >30 days / bad format / bad status → 400", async () => {
    const cookie = await login();
    const ok = await api("/api/vendor/orders", { cookie });
    expect(ok.status).toBe(200);
    expect(ok.body.counts).toEqual({ Pending: 0, Preparing: 0, Ready: 0, Completed: 0 });
    const today = ok.body.today as string;
    const shift = (d: number) => new Date(Date.parse(`${today}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);
    const cases: [string, string][] = [
      [`date=${shift(1)}`, "DATE_FUTURE"],
      [`date=${shift(-31)}`, "DATE_TOO_OLD"],
      ["date=2026-02-31", "DATE_FORMAT"],
      ["date=today", "DATE_FORMAT"],
      ["status=Cancelled", "BAD_STATUS"],
    ];
    for (const [q, code] of cases) {
      const r = await api(`/api/vendor/orders?${q}`, { cookie });
      expect([r.status, r.body.error.code]).toEqual([400, code]);
    }
    const past = await api(`/api/vendor/orders?date=${shift(-30)}`, { cookie });
    expect([past.status, past.body.readOnly]).toEqual([200, true]);
  });

  it("full workflow; skip, backward, finished, cross-site and bad ids are refused", async () => {
    const cookie = await login();
    const o = await post("/api/orders", newOrderBody());
    const id = await orderIdByToken(o.body.trackingToken);
    const adv = (expectedStatus: unknown, extra: { origin?: string } = {}, target: string | number = id) =>
      post(`/api/vendor/orders/${target}/advance`, { expectedStatus }, { cookie, ...extra });

    expect((await adv("Preparing")).status).toBe(409); // claims a later state: skip attempt
    const jump = await adv("Completed"); // claims it is already done: a skip, not "finished"
    expect([jump.status, jump.body.error.code, jump.body.error.currentStatus]).toEqual([409, "STATUS_CHANGED", "Pending"]);
    expect((await adv("Pending", { origin: EVIL_ORIGIN })).status).toBe(403);
    expect((await adv("Cancelled")).status).toBe(400);
    expect((await adv("Pending", {}, "abc")).status).toBe(404);
    expect((await adv("Pending", {}, 99999999)).status).toBe(404);

    expect((await adv("Pending")).body).toEqual({ status: "Preparing" });
    const back = await adv("Pending"); // stale tab tries again → no double step, no going back
    expect([back.status, back.body.error.currentStatus]).toEqual([409, "Preparing"]);
    expect((await adv("Preparing")).body).toEqual({ status: "Ready" });
    expect((await adv("Ready")).body).toEqual({ status: "Completed" });
    const fin = await adv("Completed");
    expect([fin.status, fin.body.error.code]).toEqual([409, "FINISHED"]);

    const list = await api("/api/vendor/orders", { cookie });
    expect(list.body.counts).toEqual({ Pending: 0, Preparing: 0, Ready: 0, Completed: 1 });
  });

  it("sold-out toggle: vendor turns a dish off, customers can no longer order it", async () => {
    const cookie = await login();
    const off = await api(`/api/vendor/foods/${food("kaprao")}`, { method: "PATCH", body: JSON.stringify({ isAvailable: false }), cookie, origin: SAME_ORIGIN });
    expect(off.status).toBe(200);
    expect((await api(`/api/vendor/foods/${food("kaprao")}`, { method: "PATCH", body: JSON.stringify({ isAvailable: "no" }), cookie, origin: SAME_ORIGIN })).status).toBe(400);
    const menu = await api("/api/menu");
    expect(menu.body.foods.find((f: { id: number }) => f.id === food("kaprao")).isAvailable).toBe(false);
    expect((await post("/api/orders", newOrderBody([{ foodId: food("kaprao"), qty: 1 }]))).status).toBe(409);
  });

  it("errors never leak SQL or stack traces", async () => {
    const cookie = await login();
    const r = await api("/api/vendor/orders?date=2026-12-04'%20OR%201=1--", { cookie });
    expect(r.status).toBe(400);
    expect(r.text).not.toMatch(/ER_|SQL|at \w+ \(|mysql/i);
  });
});
