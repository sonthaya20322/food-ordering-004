import type { OrderStatus, OrderType } from "@/domain/order-status";

export type Item = { foodId: number; foodName: string; qty: number; lineTotalSatang: number };
export type Order = {
  id: number; orderNo: string; orderDate: string; customerName: string; totalSatang: number; status: OrderStatus; orderType: OrderType;
  createdAt: string; preparingAt: string | null; readyAt: string | null; completedAt: string | null; items: Item[];
};
export type Board = { date: string; today: string; readOnly: boolean; orders: Order[]; stale: Order[]; counts: Record<OrderStatus, number> };

export const timeFmt = new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });

/** How many handed-over orders the compact list shows before "แสดงเพิ่ม". */
export const COMPLETED_PAGE = 20;

/** Takeaway orders get a box: the tag must stand out on a ticket. */
export function TakeawayTag() {
  return (
    <span className="ml-2 inline-flex shrink-0 items-center rounded-full bg-ink px-2 py-0.5 align-middle font-sans text-xs font-semibold text-white" data-testid="takeaway">
      กลับบ้าน
    </span>
  );
}
