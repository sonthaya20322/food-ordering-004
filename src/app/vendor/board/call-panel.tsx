import Link from "next/link";
import { LoaderCircle, Megaphone, Monitor } from "lucide-react";
import { shortThaiDate } from "@/domain/queue";
import { TakeawayTag, timeFmt, type Order } from "./types";

/**
 * Who must come to the counter now: every Ready order as a big number and a name, with the one
 * hand-over button. Sits at the top so the front-of-shop helper never has to open another page.
 */
export function CallPanel({ orders, today, busy, onHandOver }: {
  orders: Order[];
  today: string;
  busy: ReadonlySet<number>;
  onHandOver: (o: Order) => void;
}) {
  return (
    <section aria-labelledby="call-h" className="mt-5 rounded-[18px] bg-rail-up p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id="call-h" className="flex items-center gap-2 text-lg font-bold text-white">
          <Megaphone aria-hidden size={19} className="text-[#ff8a6b]" />
          เรียกลูกค้ามารับ
          {orders.length > 0 && <span className="num rounded-[8px] bg-st-ready px-2 font-display text-base text-white">{orders.length}</span>}
        </h2>
        <Link href="/board" className="-mr-1 inline-flex min-h-11 items-center gap-1.5 rounded-[10px] px-2 text-sm text-rail-text underline hover:bg-rail-line">
          <Monitor aria-hidden size={16} className="text-rail-soft" /> เปิดจอเรียกคิวบนทีวี
        </Link>
      </div>

      {orders.length === 0 ? (
        <p className="mt-1 text-sm text-rail-soft">ยังไม่มีออเดอร์ที่ทำเสร็จรอรับ</p>
      ) : (
        <ul className="relative -mx-3 mt-3 flex snap-x gap-3 overflow-x-auto px-3 pb-1 sm:mx-0 sm:grid sm:grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))] sm:overflow-visible sm:px-0">
          {orders.map((o) => (
            <li key={o.id} data-testid="call-entry"
              className="flex w-[11rem] shrink-0 snap-start flex-col rounded-[14px] bg-bill p-3 text-ink shadow-[var(--shadow-card)] sm:w-auto">
              <div className="flex items-start justify-between gap-2">
                <p className="queue-no text-[3.25rem]">{o.orderNo}</p>
                <div className="text-right text-sm text-ink-soft">
                  {o.orderDate !== today && (
                    <p className="mb-1 inline-block rounded-full bg-chili px-2 py-0.5 text-xs font-semibold text-white">{shortThaiDate(o.orderDate)}</p>
                  )}
                  {o.readyAt && <p className="num">เสร็จ {timeFmt.format(new Date(o.readyAt))}</p>}
                </div>
              </div>
              <p className="mt-2 flex min-w-0 items-center font-display text-lg font-semibold" title={o.customerName}><span className="truncate">{o.customerName}</span>{o.orderType === "Takeaway" && <TakeawayTag />}</p>
              <button type="button" disabled={busy.has(o.id)} onClick={() => onHandOver(o)}
                className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-[10px] bg-enamel font-display text-lg font-semibold text-white transition-[filter,transform] hover:brightness-125 active:scale-[0.99] disabled:opacity-60">
                {busy.has(o.id) && <LoaderCircle aria-hidden size={18} className="animate-spin" />}
                ลูกค้ารับแล้ว<span className="sr-only"> คิว {o.orderNo}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
