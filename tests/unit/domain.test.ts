import { describe, expect, it } from "vitest";
import { ORDER_STATUSES, canTransition, nextStatus, type OrderStatus } from "@/domain/order-status";
import { priceOrder, type MenuFood } from "@/domain/pricing";
import { daysBetween, estimateWaitMinutes, formatOrderNo, shopDate, shortThaiDate, validateViewDate } from "@/domain/queue";
import { checkoutSchema, customerNameSchema, MY_ORDERS_MAX, myTokensSchema } from "@/domain/schemas";
import { formatBaht } from "@/domain/money";

describe("order status workflow", () => {
  it("allows exactly the three forward steps", () => {
    const allowed: string[] = [];
    for (const a of ORDER_STATUSES) for (const b of ORDER_STATUSES) if (canTransition(a, b)) allowed.push(`${a}>${b}`);
    expect(allowed).toEqual(["Pending>Preparing", "Preparing>Ready", "Ready>Completed"]);
  });

  it.each([
    ["Pending", "Ready"],
    ["Pending", "Completed"],
    ["Preparing", "Completed"],
    ["Preparing", "Pending"],
    ["Ready", "Preparing"],
    ["Completed", "Ready"],
    ["Completed", "Pending"],
    ["Pending", "Pending"],
  ] as [OrderStatus, OrderStatus][])("rejects %s -> %s (skip/backward/same)", (a, b) => {
    expect(canTransition(a, b)).toBe(false);
  });

  it("has no step after Completed", () => {
    expect(nextStatus("Completed")).toBeNull();
    expect(nextStatus("Pending")).toBe("Preparing");
  });
});

describe("pricing uses the server menu only", () => {
  const menu = new Map<number, MenuFood>([
    [1, { id: 1, name: "กะเพรา", priceSatang: 6000, isAvailable: true }],
    [2, { id: 2, name: "ชาเย็น", priceSatang: 3500, isAvailable: true }],
    [3, { id: 3, name: "ต้มยำ", priceSatang: 12000, isAvailable: false }],
  ]);

  it("computes line and order totals (hand-calculated: 2x60 + 3x35 = 225 baht)", () => {
    const r = priceOrder([{ foodId: 1, qty: 2 }, { foodId: 2, qty: 3 }], menu);
    expect(r).toEqual({
      ok: true,
      totalSatang: 22500,
      lines: [
        { foodId: 1, foodName: "กะเพรา", unitPriceSatang: 6000, qty: 2, lineTotalSatang: 12000 },
        { foodId: 2, foodName: "ชาเย็น", unitPriceSatang: 3500, qty: 3, lineTotalSatang: 10500 },
      ],
    });
  });

  it("rejects unknown food ids", () => {
    expect(priceOrder([{ foodId: 99, qty: 1 }], menu)).toEqual({ ok: false, code: "UNKNOWN_FOOD", foodIds: [99] });
  });

  it("rejects sold-out food", () => {
    expect(priceOrder([{ foodId: 1, qty: 1 }, { foodId: 3, qty: 1 }], menu)).toEqual({ ok: false, code: "UNAVAILABLE", foodIds: [3] });
  });
});

describe("checkout validation", () => {
  const key = "3f2b8c1e-4d5a-4e6f-9a7b-8c9d0e1f2a3b";
  const ok = { customerName: "  สมชาย   ใจดี ", items: [{ foodId: 1, qty: 2 }], idempotencyKey: key };

  it("normalises the name and strips unknown fields such as price/total/status", () => {
    const r = checkoutSchema.safeParse({ ...ok, total: 1, status: "Completed", items: [{ foodId: 1, qty: 2, price: 1 }] });
    expect(r.success).toBe(true);
    // orderType defaults to eating at the shop when an older page sends nothing
    expect(r.data).toEqual({ customerName: "สมชาย ใจดี", items: [{ foodId: 1, qty: 2 }], idempotencyKey: key, orderType: "DineIn" });
  });

  it.each([
    ["empty name", { ...ok, customerName: "   " }],
    ["name too long", { ...ok, customerName: "ก".repeat(41) }],
    ["markup in name", { ...ok, customerName: "<script>alert(1)</script>" }],
    ["sql in name", { ...ok, customerName: "x'; DROP TABLE order_004_tb;--" }],
    ["emoji in name", { ...ok, customerName: "Bob \u{1F600}" }],
    ["empty cart", { ...ok, items: [] }],
    ["qty 0", { ...ok, items: [{ foodId: 1, qty: 0 }] }],
    ["negative qty", { ...ok, items: [{ foodId: 1, qty: -2 }] }],
    ["fractional qty", { ...ok, items: [{ foodId: 1, qty: 1.5 }] }],
    ["qty 21", { ...ok, items: [{ foodId: 1, qty: 21 }] }],
    ["qty as string", { ...ok, items: [{ foodId: 1, qty: "2" }] }],
    ["duplicate food", { ...ok, items: [{ foodId: 1, qty: 1 }, { foodId: 1, qty: 1 }] }],
    ["over 50 pieces", { ...ok, items: [1, 2, 3].map((id) => ({ foodId: id, qty: 20 })) }],
    ["21 lines", { ...ok, items: Array.from({ length: 21 }, (_, i) => ({ foodId: i + 1, qty: 1 })) }],
    ["bad idempotency key", { ...ok, idempotencyKey: "abc" }],
    ["unknown order type", { ...ok, orderType: "Delivery" }],
    ["order type wrong case", { ...ok, orderType: "takeaway" }],
    ["missing body fields", {}],
  ])("rejects %s", (_label, body) => {
    expect(checkoutSchema.safeParse(body).success).toBe(false);
  });

  it("keeps an explicit takeaway choice", () => {
    expect(checkoutSchema.parse({ ...ok, orderType: "Takeaway" }).orderType).toBe("Takeaway");
  });

  it("accepts Thai/English names with . - '", () => {
    expect(customerNameSchema.parse("O'Neil จ.")).toBe("O'Neil จ.");
  });
});

describe("queue + dates", () => {
  it("uses Bangkok date, not UTC (23:30 UTC = next day in Bangkok)", () => {
    expect(shopDate(new Date("2026-12-04T17:30:00Z"))).toBe("2026-12-05");
    expect(shopDate(new Date("2026-12-04T16:59:59Z"))).toBe("2026-12-04");
  });

  it("formats order numbers and rejects nonsense", () => {
    expect(formatOrderNo(7)).toBe("007");
    expect(formatOrderNo(123)).toBe("123");
    expect(() => formatOrderNo(0)).toThrow();
  });

  it("validates vendor view dates: no future, max 30 days back, real dates only", () => {
    const today = "2026-12-04";
    expect(validateViewDate("2026-12-04", today)).toEqual({ ok: true });
    expect(validateViewDate("2026-11-04", today)).toEqual({ ok: true });
    expect(validateViewDate("2026-11-03", today)).toEqual({ ok: false, reason: "TOO_OLD" });
    expect(validateViewDate("2026-12-05", today)).toEqual({ ok: false, reason: "FUTURE" });
    expect(validateViewDate("2026-02-31", today)).toEqual({ ok: false, reason: "FORMAT" });
    expect(validateViewDate("04/12/2026", today)).toEqual({ ok: false, reason: "FORMAT" });
    expect(validateViewDate("2026-12-04' OR 1=1", today)).toEqual({ ok: false, reason: "FORMAT" });
    expect(daysBetween("2026-11-04", "2026-12-04")).toBe(30);
  });

  it("estimates wait only with real samples (avg 300s, 2 ahead → 15 min)", () => {
    expect(estimateWaitMinutes([200, 300, 400], 2)).toBe(15);
    expect(estimateWaitMinutes([300, 300], 0)).toBeNull();
    expect(estimateWaitMinutes([10, 10, 10], 0)).toBe(1);
  });
});

describe("short Thai date on stale cards", () => {
  it("formats day and Thai month without the year", () => {
    expect(shortThaiDate("2026-12-04")).toBe("4 ธ.ค.");
    expect(shortThaiDate("2027-01-31")).toBe("31 ม.ค.");
    expect(shortThaiDate("2026-05-09")).toBe("9 พ.ค.");
  });
  it("rejects malformed dates", () => {
    for (const bad of ["2026-13-01", "2026-00-10", "2026-12-00", "2026-12-32", "04/12/2026", ""]) expect(() => shortThaiDate(bad)).toThrow(RangeError);
  });
});

describe("money", () => {
  it("formats satang as baht", () => {
    expect(formatBaht(22500)).toBe("225 บาท");
    expect(formatBaht(150)).toBe("1.5 บาท");
  });
});

describe("orders followed by one phone", () => {
  const tok = (i: number) => `${String(i).padStart(2, "0")}${"a".repeat(41)}`;

  it(`accepts 1 to ${MY_ORDERS_MAX} distinct tokens`, () => {
    expect(myTokensSchema.safeParse([tok(1)]).success).toBe(true);
    expect(myTokensSchema.safeParse(Array.from({ length: MY_ORDERS_MAX }, (_, i) => tok(i))).success).toBe(true);
  });

  it.each([
    ["none", []],
    ["one too many", Array.from({ length: MY_ORDERS_MAX + 1 }, (_, i) => tok(i))],
    ["the same token twice", [tok(1), tok(1)]],
    ["a malformed token", [tok(1), "abc"]],
    ["SQL-ish input", ["' OR 1=1 --"]],
  ])("rejects %s", (_l, list) => {
    expect(myTokensSchema.safeParse(list).success).toBe(false);
  });
});
