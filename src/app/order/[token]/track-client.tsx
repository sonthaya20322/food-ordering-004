"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BellRing, ChevronLeft, Volume2 } from "lucide-react";
import { STATUS_HINT, STATUS_LABEL, StatusIcon, StatusStamp } from "@/components/status";
import { formatBaht } from "@/domain/money";
import { ORDER_STATUSES, type OrderStatus } from "@/domain/order-status";
import { usePolling } from "@/lib/api-client";

type Track = {
  orderNo: string; customerName: string; status: OrderStatus; totalSatang: number;
  items: { foodId: number; foodName: string; unitPriceSatang: number; qty: number; lineTotalSatang: number }[];
  createdAt: string; preparingAt: string | null; readyAt: string | null; completedAt: string | null;
  ordersAhead: number | null; etaMinutes: number | null;
};

const timeFmt = new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });

function beep() {
  try {
    const ctx = new AudioContext();
    [0, 0.25].forEach((t) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.22);
    });
  } catch {
    /* audio not available */
  }
}

export function TrackClient() {
  const { token } = useParams<{ token: string }>();
  const { data, error, status: http } = usePolling<Track>(`/api/orders/track/${token}`, 4_000, (d) => d.status === "Completed");
  const finished = data?.status === "Completed";
  const [sound, setSound] = useState(false);
  const prev = useRef<OrderStatus | null>(null);

  // Alert once when the order becomes Ready: vibrate, optional sound, blinking tab title.
  useEffect(() => {
    if (!data) return;
    const was = prev.current;
    prev.current = data.status;
    if (data.status !== "Ready" || was === "Ready" || was === null) return;
    navigator.vibrate?.([300, 120, 300, 120, 300]);
    if (sound) beep();
  }, [data, sound]);

  useEffect(() => {
    if (data?.status !== "Ready") {
      document.title = data ? `คิว ${data.orderNo} · ${STATUS_LABEL[data.status]}` : "ติดตามออเดอร์";
      return;
    }
    let on = false;
    const id = setInterval(() => {
      on = !on;
      document.title = on ? `อาหารพร้อมแล้ว คิว ${data.orderNo}` : `มารับที่หน้าร้าน`;
    }, 1000);
    return () => clearInterval(id);
  }, [data?.status, data?.orderNo, data]);

  if (http === 404) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-2xl font-bold">ไม่พบออเดอร์นี้</h1>
        <p className="mt-2 text-ink-soft">ลิงก์อาจไม่ครบ ลองเปิดจากหน้าแรกที่เครื่องเดิมที่ใช้สั่ง</p>
        <Link href="/" className="mt-6 inline-block text-enamel">กลับหน้าเมนู</Link>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="mx-auto max-w-md px-4 py-10">
        {error ? <p role="alert" className="rounded-[6px] bg-chili/10 p-4 text-chili-deep">{error.message}</p> : <div className="h-64 animate-pulse rounded-[6px] bg-kraft-soft/60" />}
      </div>
    );
  }

  const stepIndex = ORDER_STATUSES.indexOf(data.status);
  const stamps: Record<OrderStatus, string | null> = {
    Pending: data.createdAt, Preparing: data.preparingAt, Ready: data.readyAt, Completed: data.completedAt,
  };

  return (
    <div className="mx-auto w-full max-w-md px-4 pb-16">
      <Link href="/" className="mt-4 inline-flex items-center gap-1 text-enamel">
        <ChevronLeft aria-hidden size={18} /> สั่งเพิ่ม
      </Link>

      {data.status === "Ready" && (
        <div role="alert" className="mt-4 flex items-center gap-3 rounded-[6px] bg-st-ready p-4 text-white">
          <BellRing aria-hidden size={28} className="shrink-0" />
          <div>
            <p className="font-display text-xl font-bold">อาหารพร้อมแล้ว</p>
            <p>แสดงเลขคิว {data.orderNo} ที่หน้าร้านเพื่อรับอาหาร</p>
          </div>
        </div>
      )}

      <section className="ticket mt-5 px-6 pb-8 pt-9 text-center" aria-labelledby="queue-label">
        <p id="queue-label" className="text-ink-soft">เลขคิวของคุณ</p>
        <p className="num font-display text-[5.5rem] font-bold leading-none text-ink" data-testid="order-no">{data.orderNo}</p>
        <p className="mt-1 text-lg">{/^คุณ/.test(data.customerName) ? data.customerName : `คุณ${data.customerName}`}</p>
        <div className="mt-4" aria-live="polite">
          <StatusStamp status={data.status} animate className="text-xl" />
          <p className="mt-3 text-ink-soft">{STATUS_HINT[data.status]}</p>
          {data.ordersAhead !== null && (
            <p className="mt-1 font-medium" data-testid="ahead">
              {data.ordersAhead > 0
                ? `มีอีก ${data.ordersAhead} คิวก่อนหน้า`
                : data.status === "Pending"
                  ? "ไม่มีคิวก่อนหน้า ร้านจะทำออเดอร์ของคุณเป็นลำดับถัดไป"
                  : "ร้านกำลังทำออเดอร์ของคุณอยู่"}
              {data.etaMinutes !== null && ` · อีกประมาณ ${data.etaMinutes} นาที`}
            </p>
          )}
        </div>
      </section>

      <ol className="mt-6 grid grid-cols-4 gap-1" aria-label="ขั้นตอนออเดอร์">
        {ORDER_STATUSES.map((s, i) => {
          const done = i <= stepIndex;
          const at = stamps[s];
          return (
            <li key={s} className="flex flex-col items-center text-center" aria-current={i === stepIndex ? "step" : undefined}>
              <span className={`grid h-10 w-10 place-items-center rounded-full border-2 ${done ? "border-roast bg-roast text-white" : "border-kraft bg-bill text-kraft"}`}>
                <StatusIcon status={s} />
              </span>
              <span className={`mt-1 text-sm ${done ? "font-semibold" : "text-ink-soft"}`}>{STATUS_LABEL[s]}</span>
              <span className="num text-xs text-ink-soft">{done && at ? timeFmt.format(new Date(at)) : " "}</span>
            </li>
          );
        })}
      </ol>

      {!finished && (
        <button
          type="button"
          onClick={() => {
            setSound((v) => !v);
            if (!sound) beep();
          }}
          aria-pressed={sound}
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-[6px] border border-roast/40 bg-bill py-3 text-roast"
        >
          <Volume2 aria-hidden size={18} />
          {sound ? "เปิดเสียงเตือนแล้ว (แตะเพื่อปิด)" : "เปิดเสียงเตือนเมื่ออาหารพร้อม"}
        </button>
      )}

      <section className="mt-6 rounded-[6px] bg-bill p-5 shadow-[var(--shadow-slip)]" aria-label="รายการอาหาร">
        <h2 className="text-lg font-bold">รายการที่สั่ง</h2>
        <ul className="mt-2 divide-y divide-dashed divide-kraft">
          {data.items.map((i) => (
            <li key={i.foodId} className="flex justify-between gap-3 py-2">
              <span>{i.foodName} <span className="num text-ink-soft">× {i.qty}</span></span>
              <span className="num">{formatBaht(i.lineTotalSatang)}</span>
            </li>
          ))}
        </ul>
        <div className="bill-rule mt-2 flex justify-between pt-3 font-display text-lg font-bold">
          <span>รวม</span>
          <span className="num text-roast">{formatBaht(data.totalSatang)}</span>
        </div>
        <p className="mt-2 text-sm text-ink-soft">ชำระเงินที่หน้าร้านตอนรับอาหาร</p>
      </section>
    </div>
  );
}
