"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CalendarDays } from "lucide-react";
import { formatBaht } from "@/domain/money";
import { shortThaiDate } from "@/domain/queue";
import { usePolling } from "@/lib/api-client";

type TopItem = { foodId: number; foodName: string; qty: number; amountSatang: number };
type HourCount = { hour: number; orders: number };
type Sales = {
  date: string; today: string;
  orderCount: number; completedCount: number; salesSatang: number; openCount: number; openSatang: number;
  topItems: TopItem[]; hourly: HourCount[];
};

const hourRange = (h: number) => `${String(h).padStart(2, "0")}:00–${String(h).padStart(2, "0")}:59 น.`;

/** Clean axis ticks for small whole counts: 0,1,2 · 0,2,4,6,8 · 0,5,10,15 … */
function ticksFor(max: number): number[] {
  const raw = Math.max(1, max) / 4;
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find((s) => s >= raw) ?? Math.ceil(raw / 100) * 100;
  const top = Math.max(step, Math.ceil(Math.max(1, max) / step) * step);
  return Array.from({ length: top / step + 1 }, (_, i) => i * step);
}

/** Orders per Bangkok hour: one series, one colour, hairline grid, the peak labelled; every bar reads out on hover, keyboard focus or tap. */
function HourlyChart({ hourly }: { hourly: HourCount[] }) {
  const max = Math.max(...hourly.map((h) => h.orders));
  const ticks = ticksFor(max);
  const top = ticks[ticks.length - 1];
  const peak = hourly.findIndex((h) => h.orders === max);
  const sparse = hourly.length > 12; // on narrow screens label every other hour

  return (
    <div>
      <div className="flex gap-2">
        {/* y-axis ticks (top padding leaves room for the peak label) */}
        <div className="relative mt-6 h-48 w-6 shrink-0 text-right text-xs text-rail-soft" aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="num absolute right-0 leading-none" style={{ bottom: `calc(${(t / top) * 100}% - 0.5em)` }}>{t}</span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1 pt-6">
          {/* gridlines: solid hairlines one step off the surface */}
          <div className="pointer-events-none absolute inset-x-0 top-6 h-48" aria-hidden>
            {ticks.map((t) => (
              <div key={t} className="absolute inset-x-0 h-px bg-rail-line" style={{ bottom: `${(t / top) * 100}%` }} />
            ))}
          </div>
          <ul className="relative flex h-48 items-end gap-[2px]" aria-label="จำนวนออเดอร์แต่ละชั่วโมง" data-testid="hourly-chart">
            {hourly.map((h, i) => {
              const pct = (h.orders / top) * 100;
              const edge = i === 0 ? "left-0" : i === hourly.length - 1 ? "right-0" : "left-1/2 -translate-x-1/2";
              return (
                <li key={h.hour} tabIndex={0} data-testid="hour-bar" data-hour={h.hour} data-orders={h.orders}
                  className="group relative flex h-full min-w-0 flex-1 items-end justify-center rounded-[4px] focus-visible:outline-offset-0">
                  <span className="sr-only">{hourRange(h.hour)} {h.orders} ออเดอร์</span>
                  {h.orders > 0 && (
                    <span aria-hidden className="block w-full max-w-6 rounded-t-[4px] bg-kraft transition-[filter] group-hover:brightness-110"
                      style={{ height: `${pct}%` }} />
                  )}
                  {i === peak && max > 0 && (
                    <span aria-hidden className="num absolute left-1/2 -translate-x-1/2 pb-1 text-sm font-semibold text-rail-text group-hover:invisible group-focus:invisible"
                      style={{ bottom: `${pct}%` }}>{h.orders}</span>
                  )}
                  <span aria-hidden
                    className={`num pointer-events-none invisible absolute z-10 mb-1.5 whitespace-nowrap rounded-[8px] bg-bill px-2.5 py-1.5 text-sm text-ink shadow-[var(--shadow-float)] group-hover:visible group-focus:visible ${edge}`}
                    style={{ bottom: `${pct}%` }}>
                    {hourRange(h.hour)} <b className="font-semibold">{h.orders} ออเดอร์</b>
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="mt-1.5 flex gap-[2px] text-xs text-rail-soft" aria-hidden>
            {hourly.map((h) => (
              <span key={h.hour} className={`num min-w-0 flex-1 text-center ${sparse && h.hour % 2 ? "max-sm:invisible" : ""}`}>{h.hour}</span>
            ))}
          </div>
        </div>
      </div>
      <p className="mt-1 text-right text-xs text-rail-soft">ชั่วโมง (เวลาไทย)</p>
      <details className="mt-3 text-sm">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-rail-text underline underline-offset-4">ดูเป็นตาราง</summary>
        <table className="mt-2 w-full max-w-sm text-left">
          <thead className="text-rail-soft">
            <tr><th scope="col" className="py-1 font-medium">ช่วงเวลา</th><th scope="col" className="py-1 text-right font-medium">ออเดอร์</th></tr>
          </thead>
          <tbody>
            {hourly.map((h) => (
              <tr key={h.hour} className="border-t border-rail-line">
                <td className="num py-1.5">{hourRange(h.hour)}</td>
                <td className="num py-1.5 text-right">{h.orders}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

export function SalesClient() {
  const router = useRouter();
  const [date, setDate] = useState<string | null>(null);
  const path = `/api/vendor/sales${date ? `?date=${date}` : ""}`;
  // Today keeps refreshing while the shop works; a past day never changes, so it is fetched once.
  const { data, error, status: http } = usePolling<Sales>(path, 30_000, (d) => d.date !== d.today);

  useEffect(() => {
    if (http === 401) router.replace("/vendor/login");
  }, [http, router]);

  if (!data) {
    return (
      <div className="mx-auto max-w-5xl px-3 py-6 sm:px-4">
        {error && http !== 401 ? <p role="alert" className="rounded-[14px] bg-chili/20 p-4 text-rail-text">{error.message}</p> : <div className="h-72 animate-pulse rounded-[16px] bg-rail-up" />}
      </div>
    );
  }

  const isToday = data.date === data.today;
  const minDate = new Date(Date.parse(`${data.today}T00:00:00Z`) - 30 * 86_400_000).toISOString().slice(0, 10);
  const dayName = isToday ? "วันนี้" : `วันที่ ${shortThaiDate(data.date)}`;

  return (
    <div className="mx-auto w-full max-w-5xl px-3 pb-16 sm:px-4">
      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[1.9rem] font-bold leading-tight text-white sm:text-4xl">ยอดขาย{dayName}</h1>
          <p className="mt-1 max-w-[60ch] text-rail-soft">นับเงินเมื่อลูกค้ารับอาหารแล้ว ออเดอร์ที่ยังไม่รับแยกไว้ต่างหาก</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex h-11 items-center gap-2 rounded-[10px] bg-rail-up px-3 text-rail-text">
            <CalendarDays aria-hidden size={17} className="text-rail-soft" />
            <span className="sr-only">เลือกวันที่</span>
            <input type="date" value={data.date} min={minDate} max={data.today}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              className="num bg-transparent outline-none [color-scheme:dark]" />
          </label>
          {!isToday && (
            <button type="button" onClick={() => setDate(null)} className="h-11 rounded-[10px] bg-bill px-4 font-semibold text-ink">กลับวันนี้</button>
          )}
        </div>
      </div>

      {error && date && <p role="alert" className="mt-3 rounded-[12px] bg-chili/25 p-3 text-rail-text">{error.message}</p>}

      {data.orderCount === 0 ? (
        <p className="mt-6 rounded-[14px] border border-dashed border-rail-line px-4 py-12 text-center text-rail-soft" data-testid="sales-empty">
          {isToday ? "วันนี้ยังไม่มีออเดอร์" : `${dayName} ไม่มีออเดอร์`}
        </p>
      ) : (
        <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <section aria-labelledby="sum-h" className="rounded-[14px] bg-bill p-5 text-ink shadow-[var(--shadow-card)]">
            <h2 id="sum-h" className="text-lg font-semibold text-ink-soft">ยอดขาย <span className="font-sans text-base font-normal">(ลูกค้ารับแล้ว)</span></h2>
            <p className="mt-1 font-display text-[2.75rem] font-bold sm:text-5xl leading-none tracking-[-0.02em] text-ink" data-testid="sales-total">{formatBaht(data.salesSatang)}</p>
            <dl className="bill-rule mt-5 grid gap-2.5 pt-4">
              <div className="flex items-baseline justify-between gap-3">
                <dt>ออเดอร์ทั้งหมด</dt>
                <dd className="num font-display text-xl font-bold" data-testid="order-count">{data.orderCount} ออเดอร์</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt>รับแล้ว</dt>
                <dd className="num font-display text-xl font-bold text-st-ready" data-testid="completed-count">{data.completedCount} ออเดอร์</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt>ยอดที่ยังไม่รับ <span className="num text-sm text-ink-soft" data-testid="open-count">({data.openCount} ออเดอร์)</span></dt>
                <dd className="num font-display text-xl font-bold text-roast" data-testid="open-total">{formatBaht(data.openSatang)}</dd>
              </div>
            </dl>
          </section>

          <section aria-labelledby="hour-h" className="rounded-[16px] bg-rail-up p-4 sm:p-5">
            <h2 id="hour-h" className="mb-4 text-lg font-bold text-white">ออเดอร์ต่อชั่วโมง</h2>
            <HourlyChart hourly={data.hourly} />
          </section>

          <section aria-labelledby="top-h" className="rounded-[14px] bg-bill p-5 text-ink shadow-[var(--shadow-card)] lg:col-span-2">
            <h2 id="top-h" className="text-lg font-bold">เมนูขายดี <span className="font-sans text-base font-normal text-ink-soft">(ลูกค้ารับแล้ว)</span></h2>
            {data.topItems.length === 0 ? (
              <p className="mt-2 text-ink-soft" data-testid="top-empty">ยังไม่มีออเดอร์ที่ลูกค้ารับแล้ว</p>
            ) : (
              <table className="mt-3 w-full text-left" data-testid="top-items">
                <thead className="text-sm text-ink-soft">
                  <tr>
                    <th scope="col" className="pb-2 font-medium">เมนู</th>
                    <th scope="col" className="pb-2 text-right font-medium">จำนวน</th>
                    <th scope="col" className="pb-2 text-right font-medium">ยอด</th>
                  </tr>
                </thead>
                <tbody>
                  {data.topItems.map((i) => (
                    <tr key={i.foodId} className="border-t border-kraft-soft" data-testid="top-item" data-food-id={i.foodId}>
                      <th scope="row" className="py-2.5 pr-3 font-normal leading-snug">{i.foodName}</th>
                      <td className="num py-2.5 text-right font-display text-lg font-bold" data-testid="top-qty">{i.qty}</td>
                      <td className="num py-2.5 pl-3 text-right whitespace-nowrap" data-testid="top-amount">{formatBaht(i.amountSatang)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
