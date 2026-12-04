"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { BellRing, CalendarDays, ChevronDown, CircleAlert, Flame, LoaderCircle, Timer } from "lucide-react";
import { STATUS_COLOR, STATUS_LABEL, StatusIcon } from "@/components/status";
import { formatBaht } from "@/domain/money";
import { nextStatus, ORDER_STATUSES, type OrderStatus } from "@/domain/order-status";
import { apiFetch, usePolling } from "@/lib/api-client";

type Item = { foodId: number; foodName: string; qty: number; lineTotalSatang: number };
type Order = {
  id: number; orderNo: string; orderDate: string; customerName: string; totalSatang: number; status: OrderStatus;
  createdAt: string; preparingAt: string | null; readyAt: string | null; completedAt: string | null; items: Item[];
};
type Board = { date: string; today: string; readOnly: boolean; orders: Order[]; stale: Order[]; counts: Record<OrderStatus, number> };

const ACTION: Record<OrderStatus, string | null> = {
  Pending: "เริ่มทำ",
  Preparing: "ทำเสร็จ เรียกลูกค้า",
  Ready: "ลูกค้ารับแล้ว",
  Completed: null,
};
const LATE_MINUTES = 15;
const timeFmt = new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });

function minutesSince(iso: string, now: number) {
  return Math.max(0, Math.floor((now - Date.parse(iso)) / 60000));
}

function useNow(ms = 30_000) {
  // Read the clock only after mount: prerendering must not bake in a build-time value.
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, ms);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [ms]);
  return now;
}

function chime() {
  try {
    const ctx = new AudioContext();
    [660, 990].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      const t = ctx.currentTime + i * 0.18;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.32);
    });
  } catch {
    /* no audio */
  }
}

const SOUND_KEY = "fo004_vendor_sound";

function useIsDesktop() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(min-width: 1024px)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia("(min-width: 1024px)").matches,
    () => true,
  );
}

export function BoardClient() {
  const router = useRouter();
  const [date, setDate] = useState<string | null>(null);
  const path = `/api/vendor/orders${date ? `?date=${date}` : ""}`;
  const { data, error, status: http, reload } = usePolling<Board>(path, 4_000);
  const [tab, setTab] = useState<OrderStatus>("Pending");
  const [notice, setNotice] = useState<{ kind: "ok" | "warn"; text: string } | null>(null);
  const [busy, setBusy] = useState<ReadonlySet<number>>(new Set());
  // The board only renders after the first fetch, so reading the saved choice here cannot mismatch hydration.
  const [sound, setSound] = useState(() => typeof window !== "undefined" && localStorage.getItem(SOUND_KEY) === "1");
  const isDesktop = useIsDesktop();
  const [prepOpen, setPrepOpen] = useState<boolean | null>(null);
  const seen = useRef<Set<number> | null>(null);
  const now = useNow();

  useEffect(() => {
    if (http === 401) router.replace("/vendor/login");
  }, [http, router]);

  // Chime when a new Pending order appears (after the first load).
  useEffect(() => {
    if (!data || data.readOnly) return;
    const ids = new Set(data.orders.map((o) => o.id));
    if (seen.current && sound && [...ids].some((id) => !seen.current!.has(id))) chime();
    seen.current = ids;
  }, [data, sound]);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(id);
  }, [notice]);

  const prepList = useMemo(() => {
    const m = new Map<string, number>();
    for (const o of [...(data?.orders ?? []), ...(data?.stale ?? [])]) {
      if (o.status !== "Pending" && o.status !== "Preparing") continue;
      for (const i of o.items) m.set(i.foodName, (m.get(i.foodName) ?? 0) + i.qty);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [data]);

  // Keep each card's button locked until the board has its new state, so a quick second tap never fires
  // against the old status (the server would refuse it, but the cook would see a warning). Other cards stay usable.
  const inFlight = useRef(new Set<number>());
  async function advance(o: Order) {
    if (inFlight.current.has(o.id)) return;
    inFlight.current.add(o.id);
    setBusy(new Set(inFlight.current));
    try {
      const r = await apiFetch<{ status: OrderStatus }>(`/api/vendor/orders/${o.id}/advance`, {
        method: "POST",
        body: JSON.stringify({ expectedStatus: o.status }),
      });
      if (r.ok) setNotice({ kind: "ok", text: `คิว ${o.orderNo} → ${STATUS_LABEL[r.data.status]}` });
      else if (r.status === 401) return router.replace("/vendor/login");
      else setNotice({ kind: "warn", text: r.error.message });
      await reload();
    } finally {
      inFlight.current.delete(o.id);
      setBusy(new Set(inFlight.current));
    }
  }

  function toggleSound() {
    const next = !sound;
    setSound(next);
    localStorage.setItem(SOUND_KEY, next ? "1" : "0");
    if (next) chime();
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        {error && http !== 401 ? <p role="alert" className="rounded-[6px] bg-chili/10 p-4 text-chili-deep">{error.message}</p> : <div className="h-64 animate-pulse rounded-[6px] bg-kraft-soft/60" />}
      </div>
    );
  }

  const byStatus = (s: OrderStatus) => data.orders.filter((o) => o.status === s);
  const minDate = new Date(Date.parse(`${data.today}T00:00:00Z`) - 30 * 86_400_000).toISOString().slice(0, 10);

  const card = (o: Order) => {
    const action = data.readOnly ? null : ACTION[o.status];
    const waited = minutesSince(o.createdAt, now);
    const late = now > 0 && !data.readOnly && (o.status === "Pending" || o.status === "Preparing") && waited >= LATE_MINUTES;
    return (
      <li key={o.id} className="rounded-[6px] bg-bill p-4 shadow-[var(--shadow-slip)]" data-testid="order-card" data-order-no={o.orderNo}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="num font-display text-3xl font-bold leading-none">{o.orderNo}</p>
            <p className="mt-1 font-medium">{o.customerName}</p>
          </div>
          <div className="text-right text-sm">
            <p className={`flex items-center justify-end gap-1 ${STATUS_COLOR[o.status]} font-semibold`}>
              <StatusIcon status={o.status} size={15} /> {STATUS_LABEL[o.status]}
            </p>
            <p className="num text-ink-soft">สั่ง {timeFmt.format(new Date(o.createdAt))}</p>
            {late && (
              <p className="mt-1 inline-flex items-center gap-1 rounded bg-chili px-1.5 py-0.5 text-xs font-semibold text-white">
                <Timer aria-hidden size={12} /> รอ {waited} นาที
              </p>
            )}
          </div>
        </div>
        <ul className="mt-3 divide-y divide-dashed divide-kraft text-[0.95rem]">
          {o.items.map((i) => (
            <li key={i.foodId} className="flex justify-between py-1.5">
              <span>{i.foodName}</span>
              <span className="num font-semibold">× {i.qty}</span>
            </li>
          ))}
        </ul>
        <div className="bill-rule mt-2 flex items-center justify-between pt-2">
          <span className="num font-display text-lg font-bold text-roast">{formatBaht(o.totalSatang)}</span>
          {action && nextStatus(o.status) && (
            <button
              type="button"
              disabled={busy.has(o.id)}
              onClick={() => advance(o)}
              className={`inline-flex h-11 items-center gap-1.5 rounded-[6px] px-4 font-semibold text-white disabled:opacity-60 ${
                o.status === "Preparing" ? "bg-st-ready hover:brightness-95" : o.status === "Ready" ? "bg-enamel hover:brightness-110" : "bg-roast hover:bg-ink"
              }`}
            >
              {busy.has(o.id) && <LoaderCircle aria-hidden size={16} className="animate-spin" />}
              {action}
            </button>
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16">
      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">ออเดอร์{data.readOnly ? `วันที่ ${data.date}` : "วันนี้"}</h1>
          {data.readOnly && <p className="text-sm text-ink-soft">ดูย้อนหลังอย่างเดียว ออเดอร์ที่ยังค้างจะขึ้นในหน้าวันนี้ให้ทำต่อ</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm">
            <CalendarDays aria-hidden size={16} className="text-roast" />
            <span className="sr-only">เลือกวันที่</span>
            <input type="date" value={data.date} min={minDate} max={data.today}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              className="h-10 rounded-[6px] border-2 border-kraft bg-white px-2" />
          </label>
          {data.readOnly && (
            <button type="button" onClick={() => setDate(null)} className="h-10 rounded-[6px] border border-roast/40 bg-bill px-3 text-roast">กลับวันนี้</button>
          )}
          <button type="button" aria-pressed={sound} onClick={toggleSound}
            className={`flex h-10 items-center gap-1.5 rounded-[6px] border px-3 ${sound ? "border-st-ready bg-st-ready text-white" : "border-roast/40 bg-bill text-roast"}`}>
            <BellRing aria-hidden size={16} /> {sound ? "เสียงเตือนเปิดอยู่" : "เปิดเสียงออเดอร์ใหม่"}
          </button>
        </div>
      </div>

      {error && date && <p role="alert" className="mt-3 rounded-[6px] bg-chili/10 p-3 text-chili-deep">{error.message}</p>}

      <div aria-live="polite" className="min-h-0">
        {notice && (
          <p className={`mt-3 flex items-center gap-2 rounded-[6px] p-3 ${notice.kind === "ok" ? "bg-st-ready/10 text-st-ready" : "bg-chili/10 text-chili-deep"}`}>
            {notice.kind === "warn" && <CircleAlert aria-hidden size={18} />} {notice.text}
          </p>
        )}
      </div>

      {data.stale.length > 0 && !data.readOnly && (
        <section className="mt-5 rounded-[6px] border-2 border-chili/50 bg-chili/5 p-4" aria-labelledby="stale-h">
          <h2 id="stale-h" className="flex items-center gap-2 text-lg font-bold text-chili-deep">
            <CircleAlert aria-hidden size={18} /> ค้างจากวันก่อน {data.stale.length} ออเดอร์
          </h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{data.stale.map(card)}</ul>
        </section>
      )}

      {prepList.length > 0 && !data.readOnly && (
        <details className="mt-5 rounded-[6px] bg-bill shadow-[var(--shadow-slip)]" open={prepOpen ?? isDesktop}
          onToggle={(e) => setPrepOpen(e.currentTarget.open)}>
          <summary className="flex cursor-pointer list-none items-center gap-2 p-4 font-bold [&::-webkit-details-marker]:hidden">
            <Flame aria-hidden size={18} className="text-chili" />
            <span>ต้องทำตอนนี้ <span className="num font-normal text-ink-soft">· {prepList.length} เมนู {prepList.reduce((n, [, q]) => n + q, 0)} จาน</span></span>
            <ChevronDown aria-hidden size={18} className="ml-auto text-roast transition-transform [details[open]_&]:rotate-180" />
          </summary>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 px-4 pb-4" data-testid="prep-list">
            {prepList.map(([name, qty]) => (
              <li key={name}><span>{name}</span> <span className="num font-display text-lg font-bold">× {qty}</span></li>
            ))}
          </ul>
        </details>
      )}

      {/* One set of columns: on mobile the tabs show one status at a time, on desktop all four sit side by side. */}
      <div className="sticky top-14 z-10 -mx-4 mt-5 grid grid-cols-4 gap-1 bg-paper/95 px-4 py-2 lg:hidden" role="tablist" aria-label="สถานะออเดอร์">
        {ORDER_STATUSES.map((s) => (
          <button key={s} type="button" role="tab" id={`tab-${s}`} aria-controls={`col-${s}`} aria-selected={tab === s} onClick={() => setTab(s)}
            className={`rounded-[6px] px-1 py-2 text-center text-sm ${tab === s ? "bg-roast text-white" : "bg-bill text-roast"}`}>
            {STATUS_LABEL[s]}
            <span className="num block font-display text-xl font-bold">{data.counts[s]}</span>
          </button>
        ))}
      </div>
      <div className="mt-3 gap-4 lg:mt-5 lg:grid lg:grid-cols-4">
        {ORDER_STATUSES.map((s) => (
          <section key={s} id={`col-${s}`} aria-labelledby={`col-h-${s}`} data-testid={`col-${s}`}
            className={`min-w-0 ${tab === s ? "block" : "hidden"} lg:block`}>
            <h2 id={`col-h-${s}`} className={`flex items-baseline justify-between border-b-2 border-current pb-1 ${STATUS_COLOR[s]} max-lg:sr-only`}>
              <span className="flex items-center gap-1.5 text-lg font-bold"><StatusIcon status={s} /> {STATUS_LABEL[s]}</span>
              <span className="num font-display text-2xl font-bold" data-testid={`count-${s}`}>{data.counts[s]}</span>
            </h2>
            <ul className="mt-3 grid gap-3 sm:max-lg:grid-cols-2">{byStatus(s).map(card)}</ul>
            {!byStatus(s).length && <p className="py-6 text-center text-sm text-ink-soft">ไม่มีออเดอร์สถานะ{STATUS_LABEL[s]}</p>}
          </section>
        ))}
      </div>
    </div>
  );
}
