"use client";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatBaht } from "@/domain/money";
import { apiFetch, usePolling } from "@/lib/api-client";
import type { MenuData } from "@/lib/menu-types";

export function MenuAdminClient() {
  const router = useRouter();
  const { data, reload } = usePolling<MenuData>("/api/menu", 15_000);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  async function toggle(id: number, isAvailable: boolean) {
    setBusy(id);
    setMsg(null);
    const r = await apiFetch(`/api/vendor/foods/${id}`, { method: "PATCH", body: JSON.stringify({ isAvailable }) });
    setBusy(null);
    if (!r.ok) {
      if (r.status === 401) return router.replace("/vendor/login");
      setMsg(r.error.message);
    }
    await reload();
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-3 pb-16 sm:px-4">
      <h1 className="mt-5 text-[1.9rem] font-bold leading-tight text-white sm:text-4xl">เมนูหมด</h1>
      <p className="mt-1 max-w-[60ch] text-rail-soft">ปิดเมนูที่วัตถุดิบหมด ลูกค้าจะสั่งเมนูนั้นไม่ได้ทันที ออเดอร์ที่สั่งไปแล้วไม่เปลี่ยน</p>
      {msg && <p role="alert" className="mt-3 rounded-[12px] bg-chili p-3 text-white">{msg}</p>}
      <p className="num mt-5 text-sm text-rail-soft">
        มีขาย {(data?.foods ?? []).filter((f) => f.isAvailable).length} · หมด {(data?.foods ?? []).filter((f) => !f.isAvailable).length}
      </p>
      <ul className="mt-2 grid gap-2">
        {(data?.foods ?? []).map((f) => (
          <li key={f.id} className={`flex items-center gap-3 rounded-[14px] p-2.5 pr-4 transition-colors ${f.isAvailable ? "bg-bill text-ink" : "bg-rail-up text-rail-text"}`} data-testid="menu-row">
            <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-[10px] bg-board">
              <Image src={f.imagePath} alt="" fill sizes="64px" className={`object-cover ${f.isAvailable ? "" : "grayscale opacity-60"}`} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-display text-lg font-semibold leading-snug">{f.name}</p>
              <p className={`num text-sm ${f.isAvailable ? "text-ink-soft" : "text-rail-soft"}`}>{formatBaht(f.priceSatang)}</p>
            </div>
            <label className="flex cursor-pointer items-center gap-2">
              <span className={`text-sm font-semibold ${f.isAvailable ? "text-st-ready" : "text-[#ffb4a4]"}`}>{f.isAvailable ? "มีขาย" : "หมด"}</span>
              <input type="checkbox" role="switch" className="peer sr-only" checked={f.isAvailable} disabled={busy === f.id}
                aria-label={`${f.name} มีขาย`} onChange={(e) => toggle(f.id, e.target.checked)} />
              <span aria-hidden className="relative h-8 w-14 rounded-full bg-rail-line transition-colors peer-checked:bg-st-ready peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-enamel after:absolute after:left-1 after:top-1 after:h-6 after:w-6 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-6" />
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
