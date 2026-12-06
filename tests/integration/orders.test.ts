import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, db } from "@/server/db";
import { setFoodAvailability } from "@/server/repositories/menu";
import { advanceOrder, boardView, createOrder, listVendorOrders, statusByTokens, trackByToken } from "@/server/repositories/order";
import { beginAttempt, markAttemptSucceeded, MAX_FAILURES, MAX_USER_FAILURES, verifyVendor } from "@/server/repositories/vendor";
import { shopDate } from "@/domain/queue";
import type { RowDataPacket } from "mysql2/promise";

const today = shopDate();
let foods: { id: number; slug: string; price: number }[] = [];
const food = (slug: string) => foods.find((f) => f.slug === slug)!;

async function resetOrders() {
  // Test DB only (setup-env refuses any DB_NAME not ending in _test).
  await db().query("DELETE FROM order_004_tb");
  await db().query("DELETE FROM order_counter_004_tb");
  await db().query("DELETE FROM login_attempt_004_tb");
  await db().query("UPDATE food_004_tb SET is_available = 1");
}

const order = (items: { foodId: number; qty: number }[], name = "ทดสอบ") =>
  createOrder({ customerName: name, items, idempotencyKey: randomUUID() });

beforeEach(async () => {
  await resetOrders();
  const [rows] = await db().query<RowDataPacket[]>("SELECT id, slug, price_satang AS price FROM food_004_tb");
  foods = rows as typeof foods;
});

afterAll(async () => {
  await resetOrders();
  await closeDb();
});

describe("create order", () => {
  it("prices from the DB and snapshots items (kaprao 60 x2 + thai-tea 35 x1 = 155 baht)", async () => {
    const r = await order([{ foodId: food("kaprao").id, qty: 2 }, { foodId: food("thai-tea").id, qty: 1 }]);
    expect(r).toMatchObject({ ok: true, orderNo: "001", totalSatang: 15500, replay: false });
    if (!r.ok) throw new Error();
    const t = await trackByToken(r.trackingToken);
    expect(t?.status).toBe("Pending");
    expect(t?.items.map((i) => [i.foodName, i.qty, i.lineTotalSatang])).toEqual([
      ["ข้าวกะเพราหมูสับไข่ดาว", 2, 12000],
      ["ชาเย็น", 1, 3500],
    ]);
    const [log] = await db().query<RowDataPacket[]>("SELECT from_status, to_status FROM order_status_log_004_tb");
    expect(log).toEqual([{ from_status: null, to_status: "Pending" }]);
  });

  it("rejects sold-out food and creates nothing (no queue number consumed)", async () => {
    await setFoodAvailability(food("tom-yum").id, false);
    const r = await order([{ foodId: food("tom-yum").id, qty: 1 }]);
    expect(r).toEqual({ ok: false, code: "UNAVAILABLE", foodIds: [food("tom-yum").id] });
    const ok = await order([{ foodId: food("water").id, qty: 1 }]);
    expect(ok).toMatchObject({ ok: true, orderNo: "001" });
  });

  it("rejects food ids that do not exist", async () => {
    expect(await order([{ foodId: 999999, qty: 1 }])).toEqual({ ok: false, code: "UNKNOWN_FOOD", foodIds: [999999] });
  });

  it("same idempotency key twice (double tap) → one order", async () => {
    const key = randomUUID();
    const input = { customerName: "กดซ้ำ", items: [{ foodId: food("water").id, qty: 1 }], idempotencyKey: key };
    const [a, b] = await Promise.all([createOrder(input), createOrder(input)]);
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(a.trackingToken).toBe(b.trackingToken);
    const [[n]] = await db().query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM order_004_tb");
    expect(Number(n.n)).toBe(1);
  });

  it("retry with the same key after the food sold out → still returns the original order", async () => {
    const key = randomUUID();
    const input = { customerName: "เน็ตหลุด", items: [{ foodId: food("tom-yum").id, qty: 1 }], idempotencyKey: key };
    const first = await createOrder(input);
    expect(first).toMatchObject({ ok: true, replay: false });
    await setFoodAvailability(food("tom-yum").id, false);
    const retry = await createOrder(input);
    expect(retry).toMatchObject({ ok: true, replay: true, orderNo: first.ok ? first.orderNo : "" });
  });

  it("20 orders at the same time get queue numbers 001..020, no gaps, no duplicates", async () => {
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => order([{ foodId: food("water").id, qty: 1 }], `คน${i}`)));
    const nos = results.map((r) => (r.ok ? r.orderNo : "x")).sort();
    expect(nos).toEqual(Array.from({ length: 20 }, (_, i) => String(i + 1).padStart(3, "0")));
  });

  it("tracking tokens are unguessable (43 url-safe chars) and unknown tokens return nothing", async () => {
    const r = await order([{ foodId: food("water").id, qty: 1 }]);
    if (!r.ok) throw new Error();
    expect(r.trackingToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await trackByToken("A".repeat(43))).toBeNull();
  });
});

describe("status workflow in the database", () => {
  async function newOrder() {
    const r = await order([{ foodId: food("water").id, qty: 1 }]);
    if (!r.ok) throw new Error();
    const [[row]] = await db().query<RowDataPacket[]>("SELECT id FROM order_004_tb WHERE tracking_token = ?", [r.trackingToken]);
    return { id: row.id as number, token: r.trackingToken };
  }

  it("walks Pending → Preparing → Ready → Completed and logs every step", async () => {
    const o = await newOrder();
    // claiming the order is already Completed is a skip attempt, not "finished"
    expect(await advanceOrder(o.id, "Completed", "vendor")).toEqual({ ok: false, code: "CONFLICT", currentStatus: "Pending" });
    expect(await advanceOrder(987654321, "Completed", "vendor")).toEqual({ ok: false, code: "NOT_FOUND" });
    expect(await advanceOrder(o.id, "Pending", "vendor")).toEqual({ ok: true, status: "Preparing" });
    expect(await advanceOrder(o.id, "Preparing", "vendor")).toEqual({ ok: true, status: "Ready" });
    expect(await advanceOrder(o.id, "Ready", "vendor")).toEqual({ ok: true, status: "Completed" });
    expect(await advanceOrder(o.id, "Completed", "vendor")).toEqual({ ok: false, code: "FINISHED" });
    const t = await trackByToken(o.token);
    expect(t?.status).toBe("Completed");
    expect(t?.preparingAt && t?.readyAt && t?.completedAt).toBeTruthy();
    const [log] = await db().query<RowDataPacket[]>("SELECT to_status FROM order_status_log_004_tb WHERE order_id = ? ORDER BY id", [o.id]);
    expect(log.map((l) => l.to_status)).toEqual(["Pending", "Preparing", "Ready", "Completed"]);
  });

  it("cannot skip: claiming the order is 'Preparing' while it is Pending → conflict, unchanged", async () => {
    const o = await newOrder();
    expect(await advanceOrder(o.id, "Preparing", "vendor")).toEqual({ ok: false, code: "CONFLICT", currentStatus: "Pending" });
    expect(await advanceOrder(o.id, "Ready", "vendor")).toEqual({ ok: false, code: "CONFLICT", currentStatus: "Pending" });
    expect((await trackByToken(o.token))?.status).toBe("Pending");
  });

  it("cannot go back: a Ready order stays Ready when a stale tab sends 'Pending'", async () => {
    const o = await newOrder();
    await advanceOrder(o.id, "Pending", "vendor");
    await advanceOrder(o.id, "Preparing", "vendor");
    expect(await advanceOrder(o.id, "Pending", "vendor")).toEqual({ ok: false, code: "CONFLICT", currentStatus: "Ready" });
    expect((await trackByToken(o.token))?.status).toBe("Ready");
  });

  it("two tabs press at the same moment → exactly one succeeds", async () => {
    const o = await newOrder();
    const rs = await Promise.all([advanceOrder(o.id, "Pending", "tab1"), advanceOrder(o.id, "Pending", "tab2")]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.filter((r) => !r.ok)).toEqual([{ ok: false, code: "CONFLICT", currentStatus: "Preparing" }]);
    const [log] = await db().query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM order_status_log_004_tb WHERE order_id = ? AND to_status = 'Preparing'", [o.id]);
    expect(Number(log[0].n)).toBe(1);
  });

  it("unknown order id → NOT_FOUND", async () => {
    expect(await advanceOrder(987654321, "Pending", "vendor")).toEqual({ ok: false, code: "NOT_FOUND" });
  });

  it("orders ahead counts only earlier unfinished orders", async () => {
    const a = await newOrder();
    const b = await newOrder();
    const c = await newOrder();
    await advanceOrder(a.id, "Pending", "vendor"); // a Preparing, still ahead
    await advanceOrder(b.id, "Pending", "vendor");
    await advanceOrder(b.id, "Preparing", "vendor"); // b Ready, not ahead any more
    expect((await trackByToken(c.token))?.ordersAhead).toBe(1);
    expect((await trackByToken(a.token))?.ordersAhead).toBe(0);
  });

  it("vendor list: counts per status; board shows number, name and eat-in/takeaway only", async () => {
    const a = await newOrder();
    await newOrder();
    await advanceOrder(a.id, "Pending", "vendor");
    const list = await listVendorOrders(today);
    expect(list.counts).toEqual({ Pending: 1, Preparing: 1, Ready: 0, Completed: 0 });
    expect(list.orders.map((o) => o.orderNo)).toEqual(["001", "002"]);
    const filtered = await listVendorOrders(today, "Preparing");
    expect(filtered.orders.map((o) => o.orderNo)).toEqual(["001"]);
    const board = await boardView(today);
    // Owner 2026-12-06: the pickup screen calls people by name (it used to show numbers only)
    expect(board).toEqual({ preparing: [{ orderNo: "001", name: "ทดสอบ", orderType: "DineIn" }], ready: [] });
    expect(JSON.stringify(board)).not.toMatch(/token|total|Satang|items|น้ำเปล่า/i);
  });

  it("unfinished orders from earlier days show up as stale for the vendor", async () => {
    const o = await newOrder();
    await db().query("UPDATE order_004_tb SET order_date = DATE_SUB(order_date, INTERVAL 1 DAY) WHERE id = ?", [o.id]);
    const list = await listVendorOrders(today);
    expect(list.orders).toHaveLength(0);
    expect(list.stale.map((s) => s.id)).toEqual([o.id]);
  });
});

describe("vendor login protection", () => {
  it("verifies the seeded vendor and rejects wrong passwords / unknown users", async () => {
    expect(await verifyVendor(process.env.VENDOR_USERNAME!, process.env.VENDOR_PASSWORD!)).toMatchObject({ username: process.env.VENDOR_USERNAME });
    expect(await verifyVendor(process.env.VENDOR_USERNAME!, "wrong-password")).toBeNull();
    expect(await verifyVendor("nobody", "whatever")).toBeNull();
  });

  // A failed attempt = reserved and never marked successful.
  const fail = (u: string, ip: string) => beginAttempt(u, ip);
  const lockedNow = async (u: string, ip: string) => (await beginAttempt(u, ip)).locked;

  it("locks the same username from the same IP after 5 failures, and one IP trying many usernames", async () => {
    for (let i = 0; i < MAX_FAILURES - 1; i++) expect((await fail("vendor", "1.1.1.1")).locked).toBe(false);
    expect((await fail("vendor", "1.1.1.1")).locked).toBe(false); // 5th attempt still tests the password
    expect(await lockedNow("vendor", "1.1.1.1")).toBe(true);
    expect(await lockedNow("vendor", "2.2.2.2")).toBe(false); // another device is not locked by someone else's typos
    for (let i = 0; i < MAX_FAILURES; i++) await fail(`u${i}`, "3.3.3.3");
    expect(await lockedNow("someone-else", "3.3.3.3")).toBe(true); // by IP
  });

  it("a parallel burst cannot slip past the lock: at most 5 of 20 reach the password check", async () => {
    const results = await Promise.all(Array.from({ length: 20 }, () => beginAttempt("vendor", "5.5.5.5")));
    // Every reservation counts all the others, so a burst may even be refused entirely; never more than 5 get through.
    expect(results.filter((r) => !r.locked).length).toBeLessThanOrEqual(MAX_FAILURES);
    const [[r]] = await db().query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM login_attempt_004_tb WHERE ip = '5.5.5.5'");
    expect(Number(r.n)).toBeLessThanOrEqual(MAX_FAILURES);
    // and the usual sequential limit still applies afterwards
    for (let i = Number(r.n); i < MAX_FAILURES; i++) expect((await fail("vendor", "5.5.5.5")).locked).toBe(false);
    expect(await lockedNow("vendor", "5.5.5.5")).toBe(true);
  });

  it("distributed guessing locks the username for new devices, but a device that logged in before still can", async () => {
    const ok = await beginAttempt("vendor", "6.6.6.6");
    await markAttemptSucceeded(ok.id); // the shop's own tablet logged in earlier
    for (let i = 0; i < MAX_USER_FAILURES; i++) await fail("vendor", `7.7.${Math.floor(i / 4)}.${i % 4}`);
    expect(await lockedNow("vendor", "8.8.8.8")).toBe(true); // attacker's next fresh IP
    expect(await lockedNow("vendor", "6.6.6.6")).toBe(false); // the shop is not locked out of its own dashboard
  });

  it("failures older than 15 minutes do not count", async () => {
    for (let i = 0; i < MAX_FAILURES; i++) await fail("vendor", "4.4.4.4");
    await db().query("UPDATE login_attempt_004_tb SET attempted_at = attempted_at - INTERVAL 16 MINUTE");
    expect(await lockedNow("vendor", "4.4.4.4")).toBe(false);
  });
});

describe("dine-in / takeaway and the orders one phone follows", () => {
  it("stores the takeaway choice and shows it to the vendor, the tracker and the board", async () => {
    const r = await createOrder({ customerName: "กลับบ้าน", items: [{ foodId: food("water").id, qty: 1 }], idempotencyKey: randomUUID(), orderType: "Takeaway" });
    if (!r.ok) throw new Error();
    const [[row]] = await db().query<RowDataPacket[]>("SELECT order_type FROM order_004_tb WHERE tracking_token = ?", [r.trackingToken]);
    expect(row.order_type).toBe("Takeaway");
    expect((await trackByToken(r.trackingToken))?.orderType).toBe("Takeaway");
    expect((await listVendorOrders(today)).orders[0].orderType).toBe("Takeaway");
    const dine = await order([{ foodId: food("water").id, qty: 1 }]);
    if (!dine.ok) throw new Error();
    expect((await trackByToken(dine.trackingToken))?.orderType).toBe("DineIn");
  });

  it("returns only known tokens, in the order asked, with no money or items", async () => {
    const a = await order([{ foodId: food("water").id, qty: 1 }], "เอ");
    const b = await order([{ foodId: food("water").id, qty: 1 }], "บี");
    if (!a.ok || !b.ok) throw new Error();
    await advanceOrder(Number((await db().query<RowDataPacket[]>("SELECT id FROM order_004_tb WHERE tracking_token = ?", [b.trackingToken]))[0][0].id), "Pending", "test");
    const unknown = "z".repeat(43);
    const got = await statusByTokens([b.trackingToken, unknown, a.trackingToken]);
    expect(got).toEqual([
      { token: b.trackingToken, orderNo: "002", customerName: "บี", status: "Preparing" },
      { token: a.trackingToken, orderNo: "001", customerName: "เอ", status: "Pending" },
    ]);
  });
});
