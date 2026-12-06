"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BellRing, ChevronLeft, Volume2 } from "lucide-react";
import { STATUS_HINT, STATUS_LABEL, StatusChip, StatusIcon } from "@/components/status";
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
        <h1 className="text-[2rem] font-bold">ไม่พบออเดอร์นี้</h1>
        <p className="mt-2 text-ink-soft">ลิงก์อาจไม่ครบ ลองเปิดจากหน้าแรกที่เครื่องเดิมที่ใช้สั่ง</p>
        <Link href="/" className="mt-6 inline-flex h-12 items-center rounded-[12px] bg-ink px-5 font-semibold text-white no-underline">กลับหน้าเมนู</Link>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="mx-auto max-w-md px-4 py-10">
        {error ? <p role="alert" className="rounded-[14px] bg-chili/10 p-4 text-chili-deep">{error.message}</p> : <div className="h-72 animate-pulse rounded-[20px] bg-board" />}
      </div>
    );
  }

  const stepIndex = ORDER_STATUSES.indexOf(data.status);
  const stamps: Record<OrderStatus, string | null> = {
    Pending: data.createdAt, Preparing: data.preparingAt, Ready: data.readyAt, Completed: data.completedAt,
  };

  const tone: Record<OrderStatus, string> = {
    Pending: "bg-roast", Preparing: "bg-st-preparing", Ready: "bg-st-ready", Completed: "bg-st-completed",
  };

  return (
    <div className="mx-auto w-full max-w-md px-3 pb-16 sm:px-4">
      <Link href="/" className="mt-5 inline-flex h-10 items-center gap-1 rounded-[10px] pr-3 font-medium text-enamel no-underline hover:underline">
        <ChevronLeft aria-hidden size={20} /> สั่งเพิ่ม
      </Link>

      {data.status === "Ready" && (
        <div role="alert" className="rise-in mt-2 flex items-center gap-3 rounded-[16px] bg-ink p-4 text-white shadow-[var(--shadow-float)]">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-st-ready">
            <BellRing aria-hidden size={24} />
          </span>
          <div>
            <p className="font-display text-xl font-bold">อาหารพร้อมแล้ว มารับได้เลย</p>
            <p className="text-white/85">แสดงเลขคิว {data.orderNo} ที่หน้าร้าน</p>
          </div>
        </div>
      )}

      <section className="mt-3 overflow-hidden rounded-[20px] bg-bill shadow-[var(--shadow-card)]" aria-labelledby="queue-label">
        <div className={`px-6 pb-6 pt-5 text-white transition-colors duration-500 ${tone[data.status]}`}>
          <div className="flex items-center justify-between">
            <p id="queue-label" className="font-medium text-white/85">เลขคิวของคุณ</p>
            <StatusChip status={data.status} animate onColor />
          </div>
          <p className="queue-no mt-2 text-[6.5rem]" data-testid="order-no">{data.orderNo}</p>
          <p className="mt-2 text-lg font-medium">{/^คุณ/.test(data.customerName) ? data.customerName : `คุณ${data.customerName}`}</p>
        </div>

        <div className="px-6 py-5" aria-live="polite">
          <p className="font-display text-lg font-semibold leading-snug">{STATUS_HINT[data.status]}</p>
          {data.ordersAhead !== null && (
            <p className="mt-1 text-ink-soft" data-testid="ahead">
              {data.ordersAhead > 0
                ? `มีอีก ${data.ordersAhead} คิวก่อนหน้า`
                : data.status === "Pending"
                  ? "ไม่มีคิวก่อนหน้า ร้านจะทำออเดอร์ของคุณเป็นลำดับถัดไป"
                  : "ร้านกำลังทำออเดอร์ของคุณอยู่"}
              {data.etaMinutes !== null && ` · อีกประมาณ ${data.etaMinutes} นาที`}
            </p>
          )}

          <ol className="mt-5 grid grid-cols-4 gap-1.5" aria-label="ขั้นตอนออเดอร์">
            {ORDER_STATUSES.map((s, i) => {
              const done = i <= stepIndex;
              const at = stamps[s];
              return (
                <li key={s} aria-current={i === stepIndex ? "step" : undefined}>
                  <span className={`block h-2 rounded-full transition-colors duration-500 ${done ? tone[data.status] : "bg-board"}`} aria-hidden />
                  <span className={`mt-2 flex items-center gap-1 text-sm ${done ? "font-semibold text-ink" : "text-ink-soft"}`}>
                    <StatusIcon status={s} size={14} /> {STATUS_LABEL[s]}
                  </span>
                  <span className="num block text-xs text-ink-soft">{done && at ? timeFmt.format(new Date(at)) : "\u00a0"}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {!finished && (
        <button
          type="button"
          onClick={() => {
            setSound((v) => !v);
            if (!sound) beep();
          }}
          aria-pressed={sound}
          className={`mt-3 flex h-13 w-full items-center justify-center gap-2 rounded-[14px] font-medium transition-colors ${
            sound ? "bg-enamel text-white" : "bg-board text-ink hover:bg-kraft-soft"
          }`}
        >
          <Volume2 aria-hidden size={18} />
          {sound ? "เปิดเสียงเตือนแล้ว (แตะเพื่อปิด)" : "เปิดเสียงเตือนเมื่ออาหารพร้อม"}
        </button>
      )}

      <section className="mt-3 rounded-[16px] bg-bill p-5 shadow-[var(--shadow-card)]" aria-label="รายการอาหาร">
        <h2 className="text-lg font-bold">รายการที่สั่ง</h2>
        <ul className="mt-2 divide-y divide-dashed divide-kraft">
          {data.items.map((i) => (
            <li key={i.foodId} className="flex justify-between gap-3 py-2.5">
              <span>{i.foodName} <span className="num text-ink-soft">× {i.qty}</span></span>
              <span className="num">{formatBaht(i.lineTotalSatang)}</span>
            </li>
          ))}
        </ul>
        <div className="bill-rule mt-2 flex items-baseline justify-between pt-3">
          <span className="font-display text-lg font-semibold">รวม</span>
          <span className="num font-display text-2xl font-bold text-roast">{formatBaht(data.totalSatang)}</span>
        </div>
        <p className="mt-2 text-sm text-ink-soft">ชำระเงินที่หน้าร้านตอนรับอาหาร</p>
      </section>
    </div>
  );
}
