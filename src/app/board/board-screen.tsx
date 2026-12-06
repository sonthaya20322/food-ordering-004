"use client";
import { useEffect, useRef, useState } from "react";
import { ChefHat, PackageCheck, ShoppingBag } from "lucide-react";
import { BrandMark } from "@/components/site-header";
import { usePolling } from "@/lib/api-client";

type Entry = { orderNo: string; name: string; orderType: "DineIn" | "Takeaway" };
type BoardData = { preparing: Entry[]; ready: Entry[] };

const clockFmt = new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });

function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 15_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  return <span className="num">{now ? clockFmt.format(now) : ""}</span>;
}

export function BoardScreen() {
  const { data, error } = usePolling<BoardData>("/api/board", 4_000);
  const prevReady = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());

  // Highlight numbers that just turned Ready so people waiting notice the change.
  useEffect(() => {
    if (!data) return;
    const now = new Set(data.ready.map((e) => e.orderNo));
    const added = prevReady.current ? [...now].filter((n) => !prevReady.current!.has(n)) : [];
    prevReady.current = now;
    if (!added.length) return;
    const t1 = setTimeout(() => setFresh(new Set(added)), 0);
    const t2 = setTimeout(() => setFresh(new Set()), 12_000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [data]);

  return (
    <div className="on-rail flex min-h-dvh flex-col bg-rail text-rail-text">
      <header className="flex items-center justify-between px-6 pb-2 pt-5 sm:px-10">
        <BrandMark tone="rail" />
        <p className="queue-no text-4xl text-white sm:text-5xl"><Clock /></p>
      </header>
      {error && <p role="alert" className="mx-6 rounded-[12px] bg-chili px-4 py-2 text-white sm:mx-10">ขาดการเชื่อมต่อ กำลังลองใหม่</p>}
      <main className="grid flex-1 gap-4 p-4 sm:p-6 md:grid-cols-[2fr_3fr] lg:px-10">
        <section aria-labelledby="b-prep" className="rounded-[24px] bg-rail-up p-6 sm:p-8">
          <h2 id="b-prep" className="flex items-center gap-3 text-3xl font-bold text-white sm:text-4xl">
            <ChefHat aria-hidden size={34} className="text-[#f2b544]" /> กำลังทำ
          </h2>
          <ul className="mt-6 flex flex-wrap gap-3" data-testid="board-preparing">
            {data?.preparing.map((e) => (
              <li key={e.orderNo} data-order-no={e.orderNo} className="max-w-[14rem] rounded-[14px] bg-rail-line px-5 py-3 text-rail-text">
                <span className="queue-no block text-5xl sm:text-6xl">{e.orderNo}</span>
                <span className="mt-1 block truncate text-xl font-semibold">{e.name}</span>
                {e.orderType === "Takeaway" && <TakeawayTag />}
              </li>
            ))}
          </ul>
          {data && !data.preparing.length && <p className="mt-6 text-2xl text-rail-soft">ยังไม่มีคิวที่กำลังทำ</p>}
        </section>
        <section aria-labelledby="b-ready" className="rounded-[24px] bg-st-ready p-6 sm:p-8">
          <h2 id="b-ready" className="flex items-center gap-3 text-3xl font-bold text-white sm:text-4xl">
            <PackageCheck aria-hidden size={34} /> พร้อมรับ เชิญที่หน้าร้าน
          </h2>
          <ul className="mt-6 flex flex-wrap gap-4" data-testid="board-ready" aria-live="polite">
            {data?.ready.map((e) => (
              <li key={e.orderNo} data-order-no={e.orderNo}
                className={`max-w-[20rem] rounded-[18px] px-7 py-5 ${fresh.has(e.orderNo) ? "pop-in bg-chili text-white ring-4 ring-white" : "bg-bill text-ink"}`}>
                <span className="queue-no block text-7xl sm:text-8xl">{e.orderNo}</span>
                <span className="mt-2 block truncate text-3xl font-bold">{e.name}</span>
                {e.orderType === "Takeaway" && <TakeawayTag />}
              </li>
            ))}
          </ul>
          {data && !data.ready.length && <p className="mt-6 text-2xl text-white/85">ยังไม่มีคิวที่พร้อมรับ</p>}
        </section>
      </main>
      <footer className="px-6 pb-5 text-lg text-rail-soft sm:px-10">สั่งอาหารได้ที่ QR หน้าร้าน · ดูสถานะของคุณบนมือถือได้ตลอด</footer>
    </div>
  );
}

function TakeawayTag() {
  return (
    <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1 text-base font-semibold text-white">
      <ShoppingBag aria-hidden size={16} /> กลับบ้าน
    </span>
  );
}
