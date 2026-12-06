import { Check, ChefHat, Clock, PackageCheck } from "lucide-react";
import type { OrderStatus } from "@/domain/order-status";

export const STATUS_LABEL: Record<OrderStatus, string> = {
  Pending: "รอทำ",
  Preparing: "กำลังทำ",
  Ready: "พร้อมรับ",
  Completed: "รับแล้ว",
};

export const STATUS_HINT: Record<OrderStatus, string> = {
  Pending: "ร้านได้รับออเดอร์แล้ว",
  Preparing: "แม่ครัวกำลังทำอาหารของคุณ",
  Ready: "อาหารเสร็จแล้ว มารับที่หน้าร้านได้เลย",
  Completed: "รับอาหารเรียบร้อย ขอบคุณที่อุดหนุน",
};

export const STATUS_COLOR: Record<OrderStatus, string> = {
  Pending: "text-st-pending",
  Preparing: "text-st-preparing",
  Ready: "text-st-ready",
  Completed: "text-st-completed",
};

/** Solid painted chip: white lettering on the status colour (all four pass 4.5:1). */
export const STATUS_FILL: Record<OrderStatus, string> = {
  Pending: "bg-st-pending",
  Preparing: "bg-st-preparing",
  Ready: "bg-st-ready",
  Completed: "bg-st-completed",
};

const ICON = { Pending: Clock, Preparing: ChefHat, Ready: PackageCheck, Completed: Check } as const;

export function StatusChip({ status, animate = false, onColor = false, className = "" }: { status: OrderStatus; animate?: boolean; onColor?: boolean; className?: string }) {
  const Icon = ICON[status];
  return (
    <span
      key={animate ? status : undefined}
      data-testid="order-status"
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-display text-sm font-semibold text-white ${onColor ? "bg-white/20" : STATUS_FILL[status]} ${animate ? "pop-in" : ""} ${className}`}
    >
      <Icon aria-hidden size={15} strokeWidth={2.5} />
      {STATUS_LABEL[status]}
    </span>
  );
}

export function StatusIcon({ status, size = 18 }: { status: OrderStatus; size?: number }) {
  const Icon = ICON[status];
  return <Icon aria-hidden size={size} strokeWidth={2.25} />;
}
