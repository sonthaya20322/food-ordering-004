"use client";
import Link from "next/link";
import { useEffect } from "react";
import { ArrowRight, BellRing } from "lucide-react";
import { StatusChip } from "@/components/status";
import type { OrderStatus } from "@/domain/order-status";
import { usePolling } from "@/lib/api-client";
import { forgetOrders, useMyOrders } from "@/lib/my-orders";

type Mine = { orders: { token: string; orderNo: string; customerName: string; status: OrderStatus }[] };

const ORDER: Record<OrderStatus, number> = { Ready: 0, Preparing: 1, Pending: 2, Completed: 3 };
const HINT: Record<OrderStatus, string> = {
  Ready: "อาหารพร้อมแล้ว มารับที่หน้าร้านได้เลย",
  Preparing: "ร้านกำลังทำ",
  Pending: "รอคิวทำ",
  Completed: "รับแล้ว",
};

/** Every order this device is still waiting for, ready ones first. Received orders drop off by themselves. */
export function MyOrdersPanel() {
  const mine = useMyOrders();
  const path = mine.length ? `/api/orders/mine?t=${mine.map((o) => o.token).join(",")}` : null;
  const { data } = usePolling<Mine>(path, 5_000);

  // Forget what the shop has handed over, and tokens the shop no longer knows.
  useEffect(() => {
    if (!data) return;
    const known = new Map(data.orders.map((o) => [o.token, o.status]));
    forgetOrders(mine.filter((o) => known.get(o.token) === undefined || known.get(o.token) === "Completed").map((o) => o.token));
  }, [data, mine]);

  if (!data || !mine.length) return null;
  const active = data.orders
    .filter((o) => o.status !== "Completed" && mine.some((m) => m.token === o.token))
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.orderNo.localeCompare(b.orderNo));
  if (!active.length) return null;

  return (
    <section className="mt-3" aria-labelledby="mine-h" data-testid="my-orders">
      <h2 id="mine-h" className="sr-only">ออเดอร์ของฉัน {active.length} รายการ</h2>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {active.map((o) => {
          const ready = o.status === "Ready";
          return (
            <li key={o.token} data-testid="my-order" className="min-w-0">
              <Link
                href={`/order/${o.token}`}
                className={`group flex items-center gap-3 rounded-[14px] px-4 py-3 no-underline shadow-[var(--shadow-card)] ${
                  ready ? "bg-st-ready text-white" : "bg-enamel text-white"
                }`}
              >
                <span className="queue-no text-3xl">{o.orderNo}</span>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="flex items-center gap-1.5 font-medium">
                    {ready && <BellRing aria-hidden size={16} />} {HINT[o.status]}
                  </span>
                  <span className="block truncate text-sm text-white/80">คุณ{o.customerName.replace(/^คุณ/, "")} · แตะเพื่อดูรายละเอียด</span>
                </span>
                <StatusChip status={o.status} onColor className="hidden sm:inline-flex" />
                <ArrowRight aria-hidden size={20} className="shrink-0 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
