// Order status workflow: Pending → Preparing → Ready → Completed.
// The ONLY source of truth for allowed transitions. No skipping, no going back.

export const ORDER_STATUSES = ["Pending", "Preparing", "Ready", "Completed"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

const NEXT: Readonly<Record<OrderStatus, OrderStatus | null>> = {
  Pending: "Preparing",
  Preparing: "Ready",
  Ready: "Completed",
  Completed: null,
};

export function isOrderStatus(v: unknown): v is OrderStatus {
  return typeof v === "string" && (ORDER_STATUSES as readonly string[]).includes(v);
}

/** The single status that may follow `current`, or null when the order is finished. */
export function nextStatus(current: OrderStatus): OrderStatus | null {
  return NEXT[current];
}

/** True only for the one forward step (no skip, no backward, nothing after Completed). */
export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return NEXT[from] === to;
}

export const ACTIVE_STATUSES: readonly OrderStatus[] = ["Pending", "Preparing", "Ready"];

/** Eat at the shop or take away: the cook packs takeaway orders in a box. */
export const ORDER_TYPES = ["DineIn", "Takeaway"] as const;
export type OrderType = (typeof ORDER_TYPES)[number];
export const ORDER_TYPE_LABEL: Record<OrderType, string> = { DineIn: "ทานที่ร้าน", Takeaway: "กลับบ้าน" };
