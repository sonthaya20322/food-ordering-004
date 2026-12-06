import "server-only";
import { randomBytes } from "node:crypto";
import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { nextStatus, type OrderStatus, ORDER_STATUSES, type OrderType } from "@/domain/order-status";
import { priceOrder, type CartLine, type PricedLine } from "@/domain/pricing";
import { estimateWaitMinutes, formatOrderNo, shopDate } from "@/domain/queue";
import { db, isDuplicateKey, withTransaction } from "../db";
import { foodsForPricing } from "./menu";

export type OrderItem = { foodId: number; foodName: string; unitPriceSatang: number; qty: number; lineTotalSatang: number };
export type VendorOrder = {
  id: number; orderNo: string; orderDate: string; customerName: string; totalSatang: number; status: OrderStatus; orderType: OrderType;
  createdAt: string; preparingAt: string | null; readyAt: string | null; completedAt: string | null; items: OrderItem[];
};

type OrderRow = RowDataPacket & {
  id: number; order_no: string; order_date: Date | string; customer_name: string; total_satang: number;
  status: OrderStatus; order_type: OrderType; tracking_token: string; created_at: Date; preparing_at: Date | null; ready_at: Date | null;
  completed_at: Date | null; queue_seq: number;
};

const iso = (d: Date | null) => (d ? d.toISOString() : null);
const dateStr = (d: Date | string) => (typeof d === "string" ? d.slice(0, 10) : d.toISOString().slice(0, 10));

// ---------- create ----------

export type CreateOrderResult =
  | { ok: true; orderNo: string; trackingToken: string; totalSatang: number; replay: boolean }
  | { ok: false; code: "UNKNOWN_FOOD" | "UNAVAILABLE"; foodIds: number[] };

class PricingError extends Error {
  constructor(public result: Extract<CreateOrderResult, { ok: false }>) {
    super(result.code);
  }
}

async function findByIdempotencyKey(key: string) {
  const [rows] = await db().execute<OrderRow[]>(
    "SELECT order_no, tracking_token, total_satang FROM order_004_tb WHERE idempotency_key = ?",
    [key],
  );
  return rows[0];
}

export async function createOrder(input: {
  customerName: string; items: CartLine[]; idempotencyKey: string; orderType?: OrderType; now?: Date;
}): Promise<CreateOrderResult> {
  // Same key again (double tap, retry after network drop) → the original order, never a second one.
  const existing = await findByIdempotencyKey(input.idempotencyKey);
  if (existing) {
    return { ok: true, orderNo: existing.order_no, trackingToken: existing.tracking_token, totalSatang: existing.total_satang, replay: true };
  }
  const orderDate = shopDate(input.now);
  const token = randomBytes(32).toString("base64url");
  try {
    return await withTransaction(async (conn) => {
      const menu = await foodsForPricing(conn, input.items.map((i) => i.foodId));
      const priced = priceOrder(input.items, menu);
      if (!priced.ok) throw new PricingError({ ok: false, code: priced.code, foodIds: priced.foodIds });

      const seq = await nextQueueSeq(conn, orderDate);
      const orderNo = formatOrderNo(seq);
      const [res] = await conn.execute<ResultSetHeader>(
        `INSERT INTO order_004_tb (order_date, queue_seq, order_no, customer_name, total_satang, status, order_type, tracking_token, idempotency_key)
         VALUES (?, ?, ?, ?, ?, 'Pending', ?, ?, ?)`,
        [orderDate, seq, orderNo, input.customerName, priced.totalSatang, input.orderType ?? "DineIn", token, input.idempotencyKey],
      );
      await insertItems(conn, res.insertId, priced.lines);
      await conn.execute(
        "INSERT INTO order_status_log_004_tb (order_id, from_status, to_status, changed_by) VALUES (?, NULL, 'Pending', 'customer')",
        [res.insertId],
      );
      return { ok: true as const, orderNo, trackingToken: token, totalSatang: priced.totalSatang, replay: false };
    });
  } catch (e) {
    if (e instanceof PricingError) return e.result;
    // Two requests with the same key raced: the loser returns the winner's order.
    if (isDuplicateKey(e, "uq_order_004_idem")) {
      const won = await findByIdempotencyKey(input.idempotencyKey);
      if (won) return { ok: true, orderNo: won.order_no, trackingToken: won.tracking_token, totalSatang: won.total_satang, replay: true };
    }
    throw e;
  }
}

/** Gapless per-day sequence: the row stays locked until commit, so concurrent orders queue up. */
async function nextQueueSeq(conn: PoolConnection, orderDate: string): Promise<number> {
  await conn.execute(
    `INSERT INTO order_counter_004_tb (order_date, last_seq) VALUES (?, 1)
     ON DUPLICATE KEY UPDATE last_seq = last_seq + 1`,
    [orderDate],
  );
  const [rows] = await conn.execute<RowDataPacket[]>("SELECT last_seq FROM order_counter_004_tb WHERE order_date = ?", [orderDate]);
  return rows[0].last_seq as number;
}

async function insertItems(conn: PoolConnection, orderId: number, lines: PricedLine[]) {
  await conn.query(
    `INSERT INTO order_item_004_tb (order_id, food_id, food_name, unit_price_satang, qty, line_total_satang) VALUES ?`,
    [lines.map((l) => [orderId, l.foodId, l.foodName, l.unitPriceSatang, l.qty, l.lineTotalSatang])],
  );
}

// ---------- read ----------

async function itemsFor(orderIds: number[]): Promise<Map<number, OrderItem[]>> {
  const out = new Map<number, OrderItem[]>();
  if (!orderIds.length) return out;
  const [rows] = await db().query<RowDataPacket[]>(
    `SELECT order_id, food_id, food_name, unit_price_satang, qty, line_total_satang
       FROM order_item_004_tb WHERE order_id IN (?) ORDER BY id`,
    [orderIds],
  );
  for (const r of rows) {
    const list = out.get(r.order_id) ?? [];
    list.push({ foodId: r.food_id, foodName: r.food_name, unitPriceSatang: r.unit_price_satang, qty: r.qty, lineTotalSatang: r.line_total_satang });
    out.set(r.order_id, list);
  }
  return out;
}

export type TrackView = {
  orderNo: string; customerName: string; status: OrderStatus; orderType: OrderType; totalSatang: number; items: OrderItem[];
  createdAt: string; preparingAt: string | null; readyAt: string | null; completedAt: string | null;
  ordersAhead: number | null; etaMinutes: number | null;
};

export async function trackByToken(token: string): Promise<TrackView | null> {
  const [rows] = await db().execute<OrderRow[]>("SELECT * FROM order_004_tb WHERE tracking_token = ?", [token]);
  const o = rows[0];
  if (!o) return null;
  const items = (await itemsFor([o.id])).get(o.id) ?? [];
  let ordersAhead: number | null = null;
  let etaMinutes: number | null = null;
  if (o.status === "Pending" || o.status === "Preparing") {
    const [[a]] = await db().execute<RowDataPacket[]>(
      `SELECT COUNT(*) AS n FROM order_004_tb
        WHERE order_date = ? AND queue_seq < ? AND status IN ('Pending','Preparing')`,
      [dateStr(o.order_date), o.queue_seq],
    );
    ordersAhead = Number(a.n);
    const [prep] = await db().query<RowDataPacket[]>(
      `SELECT TIMESTAMPDIFF(SECOND, preparing_at, ready_at) AS s FROM order_004_tb
        WHERE ready_at IS NOT NULL AND preparing_at IS NOT NULL ORDER BY ready_at DESC LIMIT 10`,
    );
    etaMinutes = estimateWaitMinutes(prep.map((p) => Number(p.s)), ordersAhead);
  }
  return {
    orderNo: o.order_no, customerName: o.customer_name, status: o.status, orderType: o.order_type, totalSatang: o.total_satang, items,
    createdAt: iso(o.created_at)!, preparingAt: iso(o.preparing_at), readyAt: iso(o.ready_at), completedAt: iso(o.completed_at),
    ordersAhead, etaMinutes,
  };
}

export type MyOrderStatus = { token: string; orderNo: string; customerName: string; status: OrderStatus };

/** Status of the orders one device is following (unknown tokens are simply left out). */
export async function statusByTokens(tokens: string[]): Promise<MyOrderStatus[]> {
  const [rows] = await db().query<RowDataPacket[]>(
    "SELECT tracking_token, order_no, customer_name, status FROM order_004_tb WHERE tracking_token IN (?)",
    [tokens],
  );
  const byToken = new Map(rows.map((r) => [r.tracking_token as string, r]));
  return tokens.flatMap((t) => {
    const r = byToken.get(t);
    return r ? [{ token: t, orderNo: r.order_no, customerName: r.customer_name, status: r.status as OrderStatus }] : [];
  });
}

export async function listVendorOrders(date: string, status?: OrderStatus) {
  const params: string[] = [date];
  let where = "order_date = ?";
  if (status) {
    where += " AND status = ?";
    params.push(status);
  }
  const [rows] = await db().execute<OrderRow[]>(
    `SELECT * FROM order_004_tb WHERE ${where} ORDER BY queue_seq ASC LIMIT 500`,
    params,
  );
  const [countRows] = await db().execute<RowDataPacket[]>(
    "SELECT status, COUNT(*) AS n FROM order_004_tb WHERE order_date = ? GROUP BY status",
    [date],
  );
  // Unfinished orders from earlier days must not disappear from the vendor's view.
  const [staleRows] = await db().execute<OrderRow[]>(
    `SELECT * FROM order_004_tb WHERE order_date < ? AND status <> 'Completed'
      ORDER BY order_date, queue_seq LIMIT 100`,
    [date],
  );
  const all = [...rows, ...staleRows];
  const items = await itemsFor(all.map((r) => r.id));
  const map = (r: OrderRow): VendorOrder => ({
    id: r.id, orderNo: r.order_no, orderDate: dateStr(r.order_date), customerName: r.customer_name, totalSatang: r.total_satang,
    status: r.status, orderType: r.order_type, createdAt: iso(r.created_at)!, preparingAt: iso(r.preparing_at), readyAt: iso(r.ready_at),
    completedAt: iso(r.completed_at), items: items.get(r.id) ?? [],
  });
  const counts = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0])) as Record<OrderStatus, number>;
  for (const c of countRows) counts[c.status as OrderStatus] = Number(c.n);
  return { orders: rows.map(map), stale: staleRows.map(map), counts };
}

// ---------- transition ----------

const STAMP: Record<OrderStatus, string | null> = {
  Pending: null, Preparing: "preparing_at", Ready: "ready_at", Completed: "completed_at",
};

export type AdvanceResult =
  | { ok: true; status: OrderStatus }
  | { ok: false; code: "NOT_FOUND" }
  | { ok: false; code: "CONFLICT"; currentStatus: OrderStatus }
  | { ok: false; code: "FINISHED" };

/**
 * Move an order exactly one step forward. The UPDATE only matches when the row is still in
 * `expected`, so two tabs pressing at once cannot both succeed and nothing can skip a step.
 */
export async function advanceOrder(orderId: number, expected: OrderStatus, actor: string): Promise<AdvanceResult> {
  const to = nextStatus(expected);
  if (!to) {
    // "Completed" has no next step. Only call it FINISHED when the order really is Completed;
    // otherwise the caller is trying to jump ahead, which is a status conflict.
    const [rows] = await db().execute<RowDataPacket[]>("SELECT status FROM order_004_tb WHERE id = ?", [orderId]);
    if (!rows.length) return { ok: false, code: "NOT_FOUND" };
    const current = rows[0].status as OrderStatus;
    return current === "Completed" ? { ok: false, code: "FINISHED" } : { ok: false, code: "CONFLICT", currentStatus: current };
  }
  const col = STAMP[to]!;
  return withTransaction(async (conn) => {
    const [res] = await conn.execute<ResultSetHeader>(
      `UPDATE order_004_tb SET status = ?, ${col} = CURRENT_TIMESTAMP(3) WHERE id = ? AND status = ?`,
      [to, orderId, expected],
    );
    if (res.affectedRows !== 1) {
      const [rows] = await conn.execute<RowDataPacket[]>("SELECT status FROM order_004_tb WHERE id = ?", [orderId]);
      if (!rows.length) return { ok: false, code: "NOT_FOUND" } as const;
      return { ok: false, code: "CONFLICT", currentStatus: rows[0].status as OrderStatus } as const;
    }
    await conn.execute(
      "INSERT INTO order_status_log_004_tb (order_id, from_status, to_status, changed_by) VALUES (?, ?, ?, ?)",
      [orderId, expected, to, actor],
    );
    return { ok: true, status: to } as const;
  });
}

// ---------- public pickup board (numbers only, no names) ----------

export type BoardEntry = { orderNo: string; name: string; orderType: OrderType };

/**
 * Pickup screen: queue number + the name the customer typed (the Owner chose names, 2026-12-06,
 * so the shop can call people) + eat-in or takeaway. Never items, totals, times or tokens.
 */
export async function boardView(date: string): Promise<{ preparing: BoardEntry[]; ready: BoardEntry[] }> {
  const [rows] = await db().execute<RowDataPacket[]>(
    `SELECT order_no, customer_name, order_type, status FROM order_004_tb
      WHERE order_date = ? AND status IN ('Preparing','Ready') ORDER BY queue_seq`,
    [date],
  );
  const entry = (r: RowDataPacket): BoardEntry => ({ orderNo: r.order_no, name: r.customer_name, orderType: r.order_type });
  return {
    preparing: rows.filter((r) => r.status === "Preparing").map(entry),
    ready: rows.filter((r) => r.status === "Ready").map(entry),
  };
}
