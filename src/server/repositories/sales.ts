import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { db } from "../db";

// Sales of one shop day: how many orders, how much money. No costs, no profit, no payments
// (the shop is paid at the counter on pickup, so "Completed" is the only point money is counted).

/** Bangkok has no daylight saving: shop time is always UTC+7. created_at is stored in UTC (see db.ts).
 * A code constant, inlined in SQL (never user input); numeric offsets need no time-zone tables. */
const SHOP_UTC_OFFSET = "+07:00";
export const TOP_ITEMS_LIMIT = 10;

export type TopItem = { foodId: number; foodName: string; qty: number; amountSatang: number };
export type HourCount = { hour: number; orders: number };
export type SalesSummary = {
  orderCount: number;
  completedCount: number;
  /** Sum of total_satang of Completed orders. */
  salesSatang: number;
  openCount: number;
  /** Sum of total_satang of orders not yet Completed. */
  openSatang: number;
  topItems: TopItem[];
  /** Orders per Bangkok hour, from the first to the last hour that had an order (gaps filled with 0). */
  hourly: HourCount[];
};

/** Contiguous hour range first..last with zeros in the gaps, so the chart never hides a quiet hour. */
export function fillHours(rows: HourCount[]): HourCount[] {
  if (!rows.length) return [];
  const by = new Map(rows.map((r) => [r.hour, r.orders]));
  const first = Math.min(...rows.map((r) => r.hour));
  const last = Math.max(...rows.map((r) => r.hour));
  return Array.from({ length: last - first + 1 }, (_, i) => ({ hour: first + i, orders: by.get(first + i) ?? 0 }));
}

export async function salesForDate(date: string): Promise<SalesSummary> {
  const [[t]] = await db().execute<RowDataPacket[]>(
    `SELECT COUNT(*) AS order_count,
            COALESCE(SUM(status = 'Completed'), 0) AS completed_count,
            COALESCE(SUM(CASE WHEN status = 'Completed' THEN total_satang ELSE 0 END), 0) AS sales_satang,
            COALESCE(SUM(CASE WHEN status <> 'Completed' THEN total_satang ELSE 0 END), 0) AS open_satang
       FROM order_004_tb WHERE order_date = ?`,
    [date],
  );
  const [items] = await db().execute<RowDataPacket[]>(
    `SELECT i.food_id, MAX(i.food_name) AS food_name, SUM(i.qty) AS qty_sum, SUM(i.line_total_satang) AS amount_satang
       FROM order_item_004_tb i
       JOIN order_004_tb o ON o.id = i.order_id
      WHERE o.order_date = ? AND o.status = 'Completed'
      GROUP BY i.food_id
      ORDER BY qty_sum DESC, amount_satang DESC, i.food_id ASC
      LIMIT ${TOP_ITEMS_LIMIT}`,
    [date],
  );
  const [hours] = await db().execute<RowDataPacket[]>(
    `SELECT HOUR(CONVERT_TZ(created_at, '+00:00', '${SHOP_UTC_OFFSET}')) AS h, COUNT(*) AS n
       FROM order_004_tb WHERE order_date = ?
      GROUP BY h ORDER BY h`,
    [date],
  );
  const orderCount = Number(t.order_count);
  const completedCount = Number(t.completed_count);
  return {
    orderCount,
    completedCount,
    salesSatang: Number(t.sales_satang),
    openCount: orderCount - completedCount,
    openSatang: Number(t.open_satang),
    topItems: items.map((r) => ({
      foodId: Number(r.food_id), foodName: String(r.food_name), qty: Number(r.qty_sum), amountSatang: Number(r.amount_satang),
    })),
    hourly: fillHours(hours.map((r) => ({ hour: Number(r.h), orders: Number(r.n) }))),
  };
}
