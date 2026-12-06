import type { Order } from "./types";

/** Normalise what staff type: Thai NFC, collapsed spaces, case-insensitive for Latin names. */
export function normaliseQuery(q: string): string {
  return q.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
}

/** A queue number or any part of the customer's name. "7" finds 007; "07" finds 007 and 107. */
export function matchesOrder(o: Pick<Order, "orderNo" | "customerName">, query: string): boolean {
  if (!query) return true;
  if (o.customerName.normalize("NFC").toLowerCase().includes(query)) return true;
  if (o.orderNo.includes(query)) return true;
  return /^\d+$/.test(query) && Number(o.orderNo) === Number(query);
}

const at = (iso: string | null | undefined) => (iso ? Date.parse(iso) : 0);

/** Kitchen order: the order that came in first is cooked (and called) first. */
export function oldestFirst(list: Order[], stamp: (o: Order) => string | null = (o) => o.createdAt): Order[] {
  return [...list].sort((a, b) => at(stamp(a) ?? a.createdAt) - at(stamp(b) ?? b.createdAt) || a.id - b.id);
}

/** Handed-over list: the one just handed over sits on top. */
export function newestHandedOver(list: Order[]): Order[] {
  return [...list].sort((a, b) => at(b.completedAt ?? b.createdAt) - at(a.completedAt ?? a.createdAt) || b.id - a.id);
}
