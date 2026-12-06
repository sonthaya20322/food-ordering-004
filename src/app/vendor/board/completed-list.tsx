import { ChevronDown } from "lucide-react";
import { formatBaht } from "@/domain/money";
import { timeFmt, type Order } from "./types";

/**
 * Handed-over orders as one cream bill with a line per order (no items, no buttons): a busy day
 * has more than a hundred of them, so big tickets would bury the orders still being cooked.
 */
export function CompletedList({ orders, limit, onMore, emptyText }: {
  orders: Order[];
  limit: number;
  onMore: () => void;
  emptyText: string;
}) {
  if (!orders.length) {
    return <p className="rounded-[14px] border border-dashed border-rail-line py-8 text-center text-sm text-rail-soft">{emptyText}</p>;
  }
  const shown = orders.slice(0, limit);
  const left = orders.length - shown.length;
  return (
    <>
      <ol className="overflow-hidden rounded-[14px] bg-bill text-ink shadow-[var(--shadow-card)]" aria-label="ออเดอร์ที่ลูกค้ารับแล้ว ล่าสุดอยู่บน">
        {shown.map((o, i) => (
          <li key={o.id} data-testid="order-card" data-order-no={o.orderNo}
            className={`grid min-h-14 grid-cols-[3.75rem_1fr_auto] items-center gap-x-3 px-3 py-2 ${i ? "bill-rule" : ""}`}>
            <p className="queue-no text-[1.75rem]">{o.orderNo}</p>
            <div className="min-w-0">
              <p className="truncate font-semibold" title={o.customerName}>{o.customerName}</p>
              <p className="num text-sm text-ink-soft">
                {o.completedAt ? `รับ ${timeFmt.format(new Date(o.completedAt))}` : `สั่ง ${timeFmt.format(new Date(o.createdAt))}`}
              </p>
            </div>
            <p className="num text-right font-display font-bold text-roast">{formatBaht(o.totalSatang)}</p>
          </li>
        ))}
      </ol>
      {left > 0 && (
        <button type="button" onClick={onMore}
          className="mt-3 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-[10px] border border-rail-line px-3 font-medium text-rail-text transition-colors hover:bg-rail-line">
          แสดงเพิ่ม <span className="num text-rail-soft">· เหลืออีก {left}</span>
          <ChevronDown aria-hidden size={17} className="text-rail-soft" />
        </button>
      )}
    </>
  );
}
