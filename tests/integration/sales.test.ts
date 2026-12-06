import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { RowDataPacket } from "mysql2/promise";
import { closeDb, db } from "@/server/db";
import { advanceOrder, createOrder } from "@/server/repositories/order";
import { fillHours, salesForDate, TOP_ITEMS_LIMIT } from "@/server/repositories/sales";
import { daysBetween, shopDate } from "@/domain/queue";
import type { OrderStatus } from "@/domain/order-status";

// Days far from today that no other test writes to, so sales of "the day" contain only this file's orders.
const today = shopDate();
const shift = (d: number) => new Date(Date.parse(`${today}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);
const DAY = shift(-17);
const NEXT_DAY = shift(-16);
const OTHER_DAY = shift(-23);
const DAYS = [DAY, NEXT_DAY, OTHER_DAY];

let foods: { id: number; slug: string; price: number }[] = [];
const food = (slug: string) => foods.find((f) => f.slug === slug)!;

async function cleanDays() {
  await db().query("DELETE FROM order_004_tb WHERE order_date IN (?)", [DAYS]);
  await db().query("DELETE FROM order_counter_004_tb WHERE order_date IN (?)", [DAYS]);
}

/** Place an order on `day` (noon Bangkok), then move it to `status` and pin created_at (UTC) to a known time. */
async function orderOn(day: string, items: { slug: string; qty: number }[], status: OrderStatus, createdUtc: string) {
  const r = await createOrder({
    customerName: "ยอดขาย",
    items: items.map((i) => ({ foodId: food(i.slug).id, qty: i.qty })),
    idempotencyKey: randomUUID(),
    now: new Date(`${day}T05:00:00Z`), // 12:00 in Bangkok → order_date = day
  });
  if (!r.ok) throw new Error(`order failed: ${JSON.stringify(r)}`);
  const [[row]] = await db().query<RowDataPacket[]>("SELECT id FROM order_004_tb WHERE tracking_token = ?", [r.trackingToken]);
  const id = row.id as number;
  const path: OrderStatus[] = ["Pending", "Preparing", "Ready", "Completed"];
  for (const from of path.slice(0, path.indexOf(status))) {
    expect(await advanceOrder(id, from, "test")).toMatchObject({ ok: true });
  }
  await db().query("UPDATE order_004_tb SET created_at = ? WHERE id = ?", [createdUtc, id]);
  return { id, totalSatang: r.totalSatang };
}

beforeAll(async () => {
  expect(daysBetween(DAY, today)).toBe(17);
  const [rows] = await db().query<RowDataPacket[]>("SELECT id, slug, price_satang AS price FROM food_004_tb");
  foods = rows as typeof foods;
  // hand-calculated totals below assume the seeded prices
  expect([food("kaprao").price, food("thai-tea").price, food("pad-thai").price, food("water").price]).toEqual([6000, 3500, 7000, 1000]);
  await db().query("UPDATE food_004_tb SET is_available = 1");
});

beforeEach(cleanDays);

afterAll(async () => {
  try {
    await cleanDays();
  } finally {
    await closeDb();
  }
});

describe("sales of one day", () => {
  it("a day with no orders is all zeros, no top items, no hours", async () => {
    expect(await salesForDate(DAY)).toEqual({
      orderCount: 0, completedCount: 0, salesSatang: 0, openCount: 0, openSatang: 0, topItems: [], hourly: [],
    });
  });

  it("counts every order, sums only Completed as sales, the rest as not-yet-collected; hours are Bangkok time", async () => {
    try {
      // A: kaprao 60 x2 + thai-tea 35 x1 = 155 baht, Completed, 03:10 UTC = 10:10 Bangkok
      const a = await orderOn(DAY, [{ slug: "kaprao", qty: 2 }, { slug: "thai-tea", qty: 1 }], "Completed", `${DAY} 03:10:00`);
      // B: pad-thai 70 x1 + thai-tea 35 x2 = 140 baht, Completed, 03:45 UTC = 10:45 Bangkok
      const b = await orderOn(DAY, [{ slug: "pad-thai", qty: 1 }, { slug: "thai-tea", qty: 2 }], "Completed", `${DAY} 03:45:00`);
      // C: kaprao 60 x1 = 60 baht, Ready (not collected yet), 05:05 UTC = 12:05 Bangkok
      const c = await orderOn(DAY, [{ slug: "kaprao", qty: 1 }], "Ready", `${DAY} 05:05:00`);
      // D: water 10 x3 = 30 baht, Pending, 17:30 UTC of the previous calendar day = 00:30 Bangkok on DAY
      const prevUtc = shift(-18);
      const d = await orderOn(DAY, [{ slug: "water", qty: 3 }], "Pending", `${prevUtc} 17:30:00`);
      expect([a.totalSatang, b.totalSatang, c.totalSatang, d.totalSatang]).toEqual([15500, 14000, 6000, 3000]);
      // a Completed order on the next day must not leak into DAY
      await orderOn(NEXT_DAY, [{ slug: "kaprao", qty: 5 }], "Completed", `${NEXT_DAY} 04:00:00`);

      const s = await salesForDate(DAY);
      expect(s.orderCount).toBe(4);
      expect(s.completedCount).toBe(2);
      expect(s.salesSatang).toBe(15500 + 14000); // 295 baht
      expect(s.openCount).toBe(2);
      expect(s.openSatang).toBe(6000 + 3000); // 90 baht
      // top items from Completed orders only: thai-tea 1+2 = 3 (105 baht), kaprao 2 (120 baht), pad-thai 1 (70 baht)
      expect(s.topItems).toEqual([
        { foodId: food("thai-tea").id, foodName: "ชาเย็น", qty: 3, amountSatang: 10500 },
        { foodId: food("kaprao").id, foodName: "ข้าวกะเพราหมูสับไข่ดาว", qty: 2, amountSatang: 12000 },
        { foodId: food("pad-thai").id, foodName: "ผัดไทยกุ้งสด", qty: 1, amountSatang: 7000 },
      ]);
      // 00:30 → hour 0 (UTC would say 17), 10:10 + 10:45 → hour 10, 12:05 → hour 12; quiet hours are 0
      expect(s.hourly).toHaveLength(13);
      expect(s.hourly.filter((h) => h.orders > 0)).toEqual([{ hour: 0, orders: 1 }, { hour: 10, orders: 2 }, { hour: 12, orders: 1 }]);
      expect(s.hourly.map((h) => h.hour)).toEqual(Array.from({ length: 13 }, (_, i) => i));
      expect(s.hourly.reduce((n, h) => n + h.orders, 0)).toBe(s.orderCount);

      const next = await salesForDate(NEXT_DAY);
      expect([next.orderCount, next.salesSatang, next.openSatang]).toEqual([1, 30000, 0]);
      expect(next.hourly).toEqual([{ hour: 11, orders: 1 }]);
    } finally {
      await cleanDays();
    }
  });

  it("orders placed but none collected yet: sales 0, all money is not-yet-collected, no top items", async () => {
    try {
      await orderOn(OTHER_DAY, [{ slug: "pad-thai", qty: 2 }], "Preparing", `${OTHER_DAY} 06:00:00`);
      await orderOn(OTHER_DAY, [{ slug: "water", qty: 1 }], "Pending", `${OTHER_DAY} 06:20:00`);
      const s = await salesForDate(OTHER_DAY);
      expect([s.orderCount, s.completedCount, s.salesSatang, s.openCount, s.openSatang]).toEqual([2, 0, 0, 2, 14000 + 1000]);
      expect(s.topItems).toEqual([]);
      expect(s.hourly).toEqual([{ hour: 13, orders: 2 }]);
    } finally {
      await cleanDays();
    }
  });

  it(`top items stop at ${TOP_ITEMS_LIMIT}, ranked by quantity then amount`, async () => {
    try {
      // one Completed order with every dish once (all qty 1 → ranked by price), plus 3 more waters to put water first
      await orderOn(DAY, foods.map((f) => ({ slug: f.slug, qty: 1 })), "Completed", `${DAY} 04:00:00`);
      await orderOn(DAY, [{ slug: "water", qty: 3 }], "Completed", `${DAY} 04:30:00`);
      const s = await salesForDate(DAY);
      expect(s.topItems).toHaveLength(TOP_ITEMS_LIMIT);
      expect(s.topItems[0]).toMatchObject({ foodId: food("water").id, qty: 4, amountSatang: 4000 });
      const rest = s.topItems.slice(1);
      expect(rest.every((i) => i.qty === 1)).toBe(true);
      expect(rest.map((i) => i.amountSatang)).toEqual([...rest.map((i) => i.amountSatang)].sort((x, y) => y - x));
      expect(rest[0]).toMatchObject({ foodId: food("tom-yum").id, amountSatang: 12000 }); // the dearest dish
      const allFoods = foods.reduce((n, f) => n + f.price, 0);
      expect(s.salesSatang).toBe(allFoods + 3000);
    } finally {
      await cleanDays();
    }
  });
});

describe("fillHours", () => {
  it("fills the gaps between the first and last hour with zeros", () => {
    expect(fillHours([])).toEqual([]);
    expect(fillHours([{ hour: 9, orders: 2 }])).toEqual([{ hour: 9, orders: 2 }]);
    expect(fillHours([{ hour: 13, orders: 1 }, { hour: 10, orders: 4 }])).toEqual([
      { hour: 10, orders: 4 }, { hour: 11, orders: 0 }, { hour: 12, orders: 0 }, { hour: 13, orders: 1 },
    ]);
  });
});
