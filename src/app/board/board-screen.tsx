"use client";
import { useEffect, useRef, useState } from "react";
import { ChefHat, PackageCheck } from "lucide-react";
import { usePolling } from "@/lib/api-client";

type BoardData = { preparing: string[]; ready: string[] };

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
    const now = new Set(data.ready);
    const added = prevReady.current ? data.ready.filter((n) => !prevReady.current!.has(n)) : [];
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
    <div className="flex min-h-dvh flex-col bg-paper">
      <header className="flex items-center justify-between border-b-4 border-enamel px-6 py-3">
        <h1 className="font-display text-2xl font-bold sm:text-3xl">ครัวตามสั่ง · จอเรียกคิว</h1>
        <p className="font-display text-2xl font-bold text-roast sm:text-3xl"><Clock /></p>
      </header>
      {error && <p role="alert" className="bg-chili px-6 py-2 text-white">ขาดการเชื่อมต่อ กำลังลองใหม่</p>}
      <main className="grid flex-1 gap-0 md:grid-cols-[2fr_3fr]">
        <section aria-labelledby="b-prep" className="border-b-2 border-dashed border-kraft p-6 md:border-b-0 md:border-r-2">
          <h2 id="b-prep" className="flex items-center gap-2 text-2xl font-bold text-st-preparing sm:text-3xl">
            <ChefHat aria-hidden size={30} /> กำลังทำ
          </h2>
          <ul className="mt-5 flex flex-wrap gap-3" data-testid="board-preparing">
            {data?.preparing.map((n) => (
              <li key={n} className="num rounded-[6px] bg-bill px-4 py-2 font-display text-4xl font-bold text-ink shadow-[var(--shadow-slip)] sm:text-5xl">{n}</li>
            ))}
          </ul>
          {data && !data.preparing.length && <p className="mt-6 text-xl text-ink-soft">ยังไม่มีคิวที่กำลังทำ</p>}
        </section>
        <section aria-labelledby="b-ready" className="bg-st-ready/5 p-6">
          <h2 id="b-ready" className="flex items-center gap-2 text-2xl font-bold text-st-ready sm:text-3xl">
            <PackageCheck aria-hidden size={30} /> พร้อมรับ เชิญที่หน้าร้าน
          </h2>
          <ul className="mt-5 flex flex-wrap gap-4" data-testid="board-ready" aria-live="polite">
            {data?.ready.map((n) => (
              <li key={n}
                className={`num rounded-[6px] px-6 py-4 font-display text-6xl font-bold text-white sm:text-7xl ${fresh.has(n) ? "bg-chili stamp-in" : "bg-st-ready"}`}>
                {n}
              </li>
            ))}
          </ul>
          {data && !data.ready.length && <p className="mt-6 text-xl text-ink-soft">ยังไม่มีคิวที่พร้อมรับ</p>}
        </section>
      </main>
      <footer className="px-6 py-3 text-ink-soft">สั่งอาหารได้ที่ QR หน้าร้าน · ดูสถานะของคุณบนมือถือได้ตลอด</footer>
    </div>
  );
}
