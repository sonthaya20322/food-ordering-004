"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BellRing, ChevronLeft, Megaphone, Printer, ShoppingBag, Volume2 } from "lucide-react";
import { STATUS_HINT, STATUS_LABEL, StatusChip, StatusIcon } from "@/components/status";
import { formatBaht } from "@/domain/money";
import { ORDER_STATUSES, ORDER_TYPE_LABEL, type OrderStatus, type OrderType } from "@/domain/order-status";
import { usePolling } from "@/lib/api-client";
import { forgetOrders, isMyOrder } from "@/lib/my-orders";

/** Seconds the thank-you shows before the customer is taken back to the menu. */
const LEAVE_AFTER_S = 5;

type Track = {
  orderNo: string; customerName: string; status: OrderStatus; orderType: OrderType; totalSatang: number;
  items: { foodId: number; foodName: string; unitPriceSatang: number; qty: number; lineTotalSatang: number }[];
  createdAt: string; preparingAt: string | null; readyAt: string | null; completedAt: string | null;
  ordersAhead: number | null; etaMinutes: number | null;
};

const timeFmt = new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });
const dateTimeFmt = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });

type Calling = { ready: { orderNo: string; name: string }[] };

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
  // The pickup screen, on the customer's own phone at the table: who the counter is calling now.
  const { data: board } = usePolling<Calling>(data && !finished ? "/api/board" : null, 6_000);
  const [sound, setSound] = useState(false);
  const prev = useRef<OrderStatus | null>(null);
  // Counting down to the menu once the shop has handed the food over (null = staying here).
  const [leaveIn, setLeaveIn] = useState<number | null>(null);
  const handled = useRef(false);

  // Handed over: this device stops following the order and heads back to the menu. Only for an
  // order this device placed; a receipt link opened elsewhere just shows the receipt.
  useEffect(() => {
    if (finished && !handled.current) {
      handled.current = true;
      if (!isMyOrder(token)) return;
      forgetOrders([token]);
      const t = setTimeout(() => setLeaveIn(LEAVE_AFTER_S), 0);
      return () => clearTimeout(t);
    }
  }, [finished, token]);

  useEffect(() => {
    if (leaveIn === null) return;
    if (leaveIn <= 0) {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full load: the menu must start fresh
      window.location.assign("/");
      return;
    }
    const t = setTimeout(() => setLeaveIn((n) => (n === null ? null : n - 1)), 1000);
    return () => clearTimeout(t);
  }, [leaveIn]);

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
      <Link href="/" className="mt-5 inline-flex h-10 items-center gap-1 rounded-[10px] pr-3 font-medium text-enamel no-underline hover:underline print:hidden">
        <ChevronLeft aria-hidden size={20} /> สั่งเพิ่ม
      </Link>

      {leaveIn !== null && (
        <div role="status" data-testid="leaving" className="rise-in mt-2 print:hidden flex items-center gap-3 rounded-[16px] bg-ink p-4 text-white shadow-[var(--shadow-float)]">
          <div className="flex-1">
            <p className="font-display text-xl font-bold">รับอาหารแล้ว ขอบคุณที่อุดหนุน</p>
            <p className="num text-white/85">กลับหน้าเมนูใน {leaveIn} วินาที</p>
          </div>
          <button type="button" onClick={() => setLeaveIn(null)} className="h-11 shrink-0 rounded-[12px] bg-white px-4 font-semibold text-ink">
            อยู่ดูใบเสร็จ
          </button>
        </div>
      )}

      {data.status === "Ready" && (
        <div role="alert" className="rise-in mt-2 flex items-center gap-3 rounded-[16px] bg-ink print:hidden p-4 text-white shadow-[var(--shadow-float)]">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-st-ready">
            <BellRing aria-hidden size={24} />
          </span>
          <div>
            <p className="font-display text-xl font-bold">อาหารพร้อมแล้ว มารับได้เลย</p>
            <p className="text-white/85">แสดงเลขคิว {data.orderNo} ที่หน้าร้าน</p>
          </div>
        </div>
      )}

      <section className="mt-3 overflow-hidden rounded-[20px] bg-bill shadow-[var(--shadow-card)] print:hidden" aria-labelledby="queue-label">
        <div className={`px-6 pb-6 pt-5 text-white transition-colors duration-500 ${tone[data.status]}`}>
          <div className="flex items-center justify-between">
            <p id="queue-label" className="font-medium text-white/85">เลขคิวของคุณ</p>
            <StatusChip status={data.status} animate onColor />
          </div>
          <p className="queue-no mt-2 text-[6.5rem]" data-testid="order-no">{data.orderNo}</p>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-lg font-medium">
            {/^คุณ/.test(data.customerName) ? data.customerName : `คุณ${data.customerName}`}
            {data.orderType === "Takeaway" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-sm font-semibold" data-testid="order-type">
                <ShoppingBag aria-hidden size={14} /> กลับบ้าน
              </span>
            )}
          </p>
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

      {!finished && board && (
        <section className="mt-3 rounded-[16px] bg-rail p-4 text-rail-text shadow-[var(--shadow-card)] print:hidden" aria-labelledby="calling-h" data-testid="calling">
          <h2 id="calling-h" className="flex items-center gap-2 font-display text-lg font-semibold text-white">
            <Megaphone aria-hidden size={18} /> หน้าร้านกำลังเรียก
          </h2>
          {board.ready.length ? (
            <ul className="mt-2 flex flex-wrap gap-2">
              {board.ready.map((e) => (
                <li key={e.orderNo} className={`rounded-[10px] px-3 py-1.5 ${e.orderNo === data.orderNo ? "bg-st-ready text-white" : "bg-rail-up"}`}>
                  <span className="queue-no text-2xl">{e.orderNo}</span> <span className="text-sm">{e.name}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm text-rail-soft">ยังไม่มีคิวที่พร้อมรับ</p>
          )}
        </section>
      )}

      {!finished && (
        <button
          type="button"
          onClick={() => {
            setSound((v) => !v);
            if (!sound) beep();
          }}
          aria-pressed={sound}
          className={`mt-3 flex h-13 w-full items-center justify-center gap-2 rounded-[14px] font-medium transition-colors print:hidden ${
            sound ? "bg-enamel text-white" : "bg-board text-ink hover:bg-kraft-soft"
          }`}
        >
          <Volume2 aria-hidden size={18} />
          {sound ? "เปิดเสียงเตือนแล้ว (แตะเพื่อปิด)" : "เปิดเสียงเตือนเมื่ออาหารพร้อม"}
        </button>
      )}

      <section className="mt-3 rounded-[16px] bg-bill p-5 shadow-[var(--shadow-card)] print:mt-0 print:shadow-none" aria-labelledby="receipt-h" data-testid="receipt">
        <div className="flex items-center justify-between gap-3">
          <h2 id="receipt-h" className="text-lg font-bold">ใบเสร็จ</h2>
          <button type="button" onClick={() => window.print()} className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-board px-3 text-sm font-medium text-ink hover:bg-kraft-soft print:hidden">
            <Printer aria-hidden size={16} /> พิมพ์ / บันทึก PDF
          </button>
        </div>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-sm">
          <dt className="text-ink-soft">ร้าน</dt><dd>ครัวตามสั่ง</dd>
          <dt className="text-ink-soft">เลขคิว</dt><dd className="num font-semibold">{data.orderNo}</dd>
          <dt className="text-ink-soft">ชื่อ</dt><dd>{data.customerName}</dd>
          <dt className="text-ink-soft">แบบ</dt><dd>{ORDER_TYPE_LABEL[data.orderType]}</dd>
          <dt className="text-ink-soft">สั่งเมื่อ</dt><dd className="num">{dateTimeFmt.format(new Date(data.createdAt))}</dd>
        </dl>
        <ul className="bill-rule mt-3 divide-y divide-dashed divide-kraft pt-1">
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
