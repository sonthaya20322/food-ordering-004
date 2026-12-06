"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { BellRing, CalendarDays, Check, ChevronDown, CircleAlert, Flame, LoaderCircle, Search, Timer, X } from "lucide-react";
import { STATUS_FILL, STATUS_LABEL, StatusIcon } from "@/components/status";
import { formatBaht } from "@/domain/money";
import { nextStatus, ORDER_STATUSES, type OrderStatus } from "@/domain/order-status";
import { shortThaiDate } from "@/domain/queue";
import { apiFetch, usePolling } from "@/lib/api-client";
import { CallPanel } from "./board/call-panel";
import { CompletedList } from "./board/completed-list";
import { matchesOrder, newestHandedOver, normaliseQuery, oldestFirst } from "./board/search";
import { COMPLETED_PAGE, TakeawayTag, timeFmt, type Board, type Order } from "./board/types";

const ACTION: Record<OrderStatus, string | null> = {
  Pending: "เริ่มทำ",
  Preparing: "ทำเสร็จ เรียกลูกค้า",
  Ready: "ลูกค้ารับแล้ว",
  Completed: null,
};
const LATE_MINUTES = 15;
const WARN_MINUTES = 8;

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
  const [query, setQuery] = useState("");
  const [completedLimit, setCompletedLimit] = useState(COMPLETED_PAGE);
  const searchRef = useRef<HTMLInputElement>(null);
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
      <div className="mx-auto max-w-7xl px-3 py-6 sm:px-4">
        {error && http !== 401 ? <p role="alert" className="rounded-[14px] bg-chili/20 p-4 text-rail-text">{error.message}</p> : <div className="h-72 animate-pulse rounded-[16px] bg-rail-up" />}
      </div>
    );
  }

  // Search runs over what the board already holds (one day, up to 500 orders, plus the left-overs).
  const q = normaliseQuery(query);
  const found = (o: Order) => matchesOrder(o, q);
  const shownOrders = q ? data.orders.filter(found) : data.orders;
  const shownStale = q ? data.stale.filter(found) : data.stale;
  // Oldest first, so the next order to cook (or to call) is always on top; handed-over ones newest first.
  const byStatus = (s: OrderStatus) => {
    const list = shownOrders.filter((o) => o.status === s);
    if (s === "Completed") return newestHandedOver(list);
    return s === "Ready" ? oldestFirst(list, (o) => o.readyAt) : oldestFirst(list);
  };
  const columns = Object.fromEntries(ORDER_STATUSES.map((s) => [s, byStatus(s)])) as Record<OrderStatus, Order[]>;
  const toCall = data.readOnly ? [] : oldestFirst([...data.stale, ...data.orders].filter((o) => o.status === "Ready"), (o) => o.readyAt);
  const minDate = new Date(Date.parse(`${data.today}T00:00:00Z`) - 30 * 86_400_000).toISOString().slice(0, 10);

  const card = (o: Order) => {
    const action = data.readOnly ? null : ACTION[o.status];
    const waited = minutesSince(o.createdAt, now);
    const cooking = o.status === "Pending" || o.status === "Preparing";
    const showAge = now > 0 && !data.readOnly && cooking && o.orderDate === data.today;
    const urgency = waited >= LATE_MINUTES ? "late" : waited >= WARN_MINUTES ? "warn" : "ok";
    const ageColor = { ok: "text-st-ready", warn: "text-late", late: "text-chili" }[urgency];
    const ageFill = { ok: "bg-st-ready", warn: "bg-late", late: "bg-chili" }[urgency];
    const doneAt = o.status === "Ready" ? o.readyAt : o.status === "Completed" ? o.completedAt : null;
    return (
      <li key={o.id} className={`flex flex-col rounded-[14px] bg-bill text-ink shadow-[var(--shadow-card)] ${o.orderDate !== data.today && !data.readOnly ? "w-[272px] shrink-0 snap-start" : ""}`} data-testid="order-card" data-order-no={o.orderNo}>
        <div className="px-4 pt-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {o.orderDate !== data.today && (
                <p className="mb-1 inline-block rounded-full bg-chili px-2 py-0.5 text-xs font-semibold text-white" data-testid="order-date">{shortThaiDate(o.orderDate)}</p>
              )}
              <p className="queue-no text-[2.75rem]">{o.orderNo}</p>
            </div>
            <div className="text-right">
              {showAge ? (
                <p className={`num font-display text-2xl font-bold leading-none ${ageColor}`} data-testid="order-age">
                  {waited}<span className="ml-0.5 text-sm font-semibold">นาที</span>
                </p>
              ) : (
                <p className="flex items-center justify-end gap-1 text-sm font-semibold text-ink-soft">
                  <StatusIcon status={o.status} size={14} /> {STATUS_LABEL[o.status]}
                </p>
              )}
              <p className="num mt-1 text-sm text-ink-soft">
                {doneAt ? `${STATUS_LABEL[o.status]} ${timeFmt.format(new Date(doneAt))}` : `สั่ง ${timeFmt.format(new Date(o.createdAt))}`}
              </p>
            </div>
          </div>
          {showAge && (
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-board" aria-hidden>
              <div className={`h-full rounded-full ${ageFill}`} style={{ width: `${Math.max(6, Math.min(100, (waited / LATE_MINUTES) * 100))}%` }} />
            </div>
          )}
          {showAge && urgency === "late" && (
            <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-chili px-2 py-0.5 text-xs font-semibold text-white">
              <Timer aria-hidden size={12} /> รอนานเกิน {LATE_MINUTES} นาที
            </p>
          )}
          <p className="mt-2 flex min-w-0 items-center font-display text-lg font-semibold"><span className="truncate">{o.customerName}</span>{o.orderType === "Takeaway" && <TakeawayTag />}</p>
        </div>

        <ul className="bill-rule mx-4 mt-3 space-y-2 pt-3">
          {o.items.map((i) => (
            <li key={i.foodId} className="flex items-center gap-2.5">
              <span className="num grid h-7 min-w-7 place-items-center rounded-[7px] bg-ink px-1.5 font-display font-bold text-white" aria-hidden>{i.qty}</span>
              <span className="leading-snug">{i.foodName}<span className="sr-only"> × {i.qty}</span></span>
            </li>
          ))}
        </ul>

        <div className="mt-auto px-4 pb-4 pt-3">
          <p className="num text-right font-display text-lg font-bold text-roast">{formatBaht(o.totalSatang)}</p>
          {action && nextStatus(o.status) && (
            <button
              type="button"
              disabled={busy.has(o.id)}
              onClick={() => advance(o)}
              className={`mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-[10px] font-display text-lg font-semibold text-white transition-[filter,transform] active:scale-[0.99] disabled:opacity-60 ${
                o.status === "Preparing" ? "bg-st-ready hover:brightness-110" : o.status === "Ready" ? "bg-enamel hover:brightness-125" : "bg-ink hover:brightness-150"
              }`}
            >
              {busy.has(o.id) && <LoaderCircle aria-hidden size={18} className="animate-spin" />}
              {action}
            </button>
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-3 pb-16 sm:px-4">
      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[1.9rem] font-bold leading-tight text-white sm:text-4xl">ออเดอร์{data.readOnly ? `วันที่ ${data.date}` : "วันนี้"}</h1>
          {data.readOnly && <p className="text-rail-soft">ดูย้อนหลังอย่างเดียว ออเดอร์ที่ยังค้างจะขึ้นในหน้าวันนี้ให้ทำต่อ</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex h-11 items-center gap-2 rounded-[10px] bg-rail-up px-3 text-rail-text">
            <CalendarDays aria-hidden size={17} className="text-rail-soft" />
            <span className="sr-only">เลือกวันที่</span>
            <input type="date" value={data.date} min={minDate} max={data.today}
              onChange={(e) => {
                if (!e.target.value) return;
                setDate(e.target.value);
                setCompletedLimit(COMPLETED_PAGE);
              }}
              className="num bg-transparent outline-none [color-scheme:dark]" />
          </label>
          {data.readOnly && (
            <button type="button" onClick={() => setDate(null)} className="h-11 rounded-[10px] bg-bill px-4 font-semibold text-ink">กลับวันนี้</button>
          )}
          <button type="button" aria-pressed={sound} onClick={toggleSound}
            className={`flex h-11 items-center gap-1.5 rounded-[10px] px-4 font-medium transition-colors ${sound ? "bg-st-ready text-white" : "bg-rail-up text-rail-text hover:bg-rail-line"}`}>
            <BellRing aria-hidden size={17} /> {sound ? "เสียงเตือนเปิดอยู่" : "เปิดเสียงออเดอร์ใหม่"}
          </button>
        </div>
      </div>

      {error && date && <p role="alert" className="mt-3 rounded-[12px] bg-chili/25 p-3 text-rail-text">{error.message}</p>}

      <div aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-4 z-40 flex justify-center">
        {notice && (
          <p key={notice.text} className={`rise-in flex items-center gap-2 rounded-[14px] px-4 py-3 font-medium shadow-[var(--shadow-float)] ${notice.kind === "ok" ? "bg-bill text-ink" : "bg-chili text-white"}`}>
            {notice.kind === "warn" ? <CircleAlert aria-hidden size={18} /> : <Check aria-hidden size={18} className="text-st-ready" />} {notice.text}
          </p>
        )}
      </div>

      {!data.readOnly && <CallPanel orders={toCall} today={data.today} busy={busy} onHandOver={advance} />}

      {data.stale.length > 0 && !data.readOnly && (!q || shownStale.length > 0) && (
        <section className="mt-5 rounded-[16px] bg-chili/15 p-3 ring-1 ring-chili/50 sm:p-4" aria-labelledby="stale-h">
          <h2 id="stale-h" className="flex items-center gap-2 text-lg font-bold text-[#ffb4a4]">
            <CircleAlert aria-hidden size={18} /> ค้างจากวันก่อน {data.stale.length} ออเดอร์
          </h2>
          <ul className="relative -mx-3 mt-3 flex snap-x gap-3 overflow-x-auto px-3 pb-2 sm:-mx-4 sm:px-4">{oldestFirst(shownStale).map(card)}</ul>
          {shownStale.length > 1 && <p className="mt-1 text-sm text-rail-soft">เลื่อนซ้าย-ขวาเพื่อดูทั้งหมด</p>}
        </section>
      )}

      {prepList.length > 0 && !data.readOnly && (
        <details className="mt-4 rounded-[16px] bg-rail-up" open={prepOpen ?? isDesktop}
          onToggle={(e) => setPrepOpen(e.currentTarget.open)}>
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 py-3 font-display text-lg font-bold text-white [&::-webkit-details-marker]:hidden">
            <Flame aria-hidden size={19} className="text-[#ff8a6b]" />
            <span>ต้องทำตอนนี้ <span className="num font-sans text-base font-normal text-rail-soft">· {prepList.length} เมนู {prepList.reduce((n, [, qty]) => n + qty, 0)} จาน</span></span>
            <ChevronDown aria-hidden size={19} className="ml-auto text-rail-soft transition-transform [details[open]_&]:rotate-180" />
          </summary>
          <ul className="flex flex-wrap gap-2 px-4 pb-4" data-testid="prep-list">
            {prepList.map(([name, qty]) => (
              <li key={name} className="flex items-center gap-2 rounded-[10px] bg-bill py-1.5 pl-3 pr-1.5 text-ink">
                <span>{name}</span>
                <span className="num grid h-7 min-w-7 place-items-center rounded-[7px] bg-chili px-1.5 font-display font-bold text-white">{qty}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="flex h-12 w-full max-w-md items-center rounded-[12px] bg-rail-up text-rail-text focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-rail-text">
          <label className="flex h-full min-w-0 flex-1 items-center gap-2 pl-3">
            <Search aria-hidden size={18} className="shrink-0 text-rail-soft" />
            <span className="sr-only">ค้นหาเลขคิวหรือชื่อ</span>
            <input ref={searchRef} type="search" value={query} placeholder="ค้นหาเลขคิวหรือชื่อ" autoComplete="off" enterKeyHint="search"
              onChange={(e) => {
                setQuery(e.target.value);
                setCompletedLimit(COMPLETED_PAGE);
              }}
              className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-rail-soft [&::-webkit-search-cancel-button]:appearance-none" />
          </label>
          {query && (
            <button type="button" aria-label="ล้างคำค้น" onClick={() => {
                setQuery("");
                searchRef.current?.focus();
              }}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-[10px] text-rail-soft transition-colors hover:bg-rail-line hover:text-rail-text">
              <X aria-hidden size={18} />
            </button>
          )}
        </div>
        {q && (
          <p className="text-sm text-rail-soft" role="status">
            พบ <span className="num">{shownOrders.length + (data.readOnly ? 0 : shownStale.length)}</span> ออเดอร์
          </p>
        )}
      </div>

      {/* One set of columns: on mobile the tabs show one status at a time, on desktop all four sit side by side,
          each scrolling inside itself so a 150-order day never pushes the board off the screen. */}
      <div className="sticky top-[84px] z-10 -mx-3 mt-2 bg-rail/95 px-3 py-2 sm:-mx-4 sm:px-4 lg:hidden">
        <div className="grid grid-cols-4 gap-1 rounded-[14px] bg-rail-up p-1" role="tablist" aria-label="สถานะออเดอร์">
          {ORDER_STATUSES.map((s) => (
            <button key={s} type="button" role="tab" id={`tab-${s}`} aria-controls={`col-${s}`} aria-selected={tab === s} onClick={() => setTab(s)}
              className={`min-h-11 rounded-[10px] px-1 py-1.5 text-center text-sm transition-colors ${tab === s ? "bg-bill font-semibold text-ink" : "text-rail-soft"}`}>
              {STATUS_LABEL[s]}
              {/* While searching the tabs count the matches, so a hit in another status is never missed. */}
              <span className="num block font-display text-xl font-bold">{q ? columns[s].length : data.counts[s]}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="mt-2 gap-3 lg:mt-4 lg:grid lg:grid-cols-4">
        {ORDER_STATUSES.map((s) => {
          const list = columns[s];
          const emptyText = q ? `ไม่พบ "${query.trim()}" ในสถานะ${STATUS_LABEL[s]}` : `ไม่มีออเดอร์สถานะ${STATUS_LABEL[s]}`;
          return (
            <section key={s} id={`col-${s}`} aria-labelledby={`col-h-${s}`} data-testid={`col-${s}`}
              className={`min-w-0 lg:flex lg:max-h-[calc(100dvh-6.5rem)] lg:flex-col lg:rounded-[18px] lg:bg-rail-up lg:p-3 ${tab === s ? "block" : "hidden"}`}>
              <h2 id={`col-h-${s}`} className="flex items-center justify-between gap-2 px-1 pb-1 text-white max-lg:sr-only">
                <span className="flex items-center gap-2 text-lg font-bold">
                  <span className={`h-2.5 w-2.5 rounded-full ${STATUS_FILL[s]} ring-2 ring-white/30`} aria-hidden /> {STATUS_LABEL[s]}
                </span>
                <span className="flex items-baseline gap-2">
                  {q && <span className="num font-sans text-sm font-normal text-rail-soft">พบ {list.length}</span>}
                  <span className="num font-display text-3xl font-bold" data-testid={`count-${s}`}>{data.counts[s]}</span>
                </span>
              </h2>
              <div className="mt-2 lg:-mx-1 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-1 lg:pb-1">
                {s === "Completed" ? (
                  <CompletedList orders={list} limit={completedLimit} emptyText={emptyText}
                    onMore={() => setCompletedLimit((n) => n + COMPLETED_PAGE)} />
                ) : list.length ? (
                  <ul className="grid gap-3 sm:max-lg:grid-cols-2">{list.map(card)}</ul>
                ) : (
                  <p className="rounded-[14px] border border-dashed border-rail-line py-8 text-center text-sm text-rail-soft">{emptyText}</p>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
