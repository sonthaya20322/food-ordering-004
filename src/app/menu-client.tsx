"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, BellRing, Plus, ShoppingBasket, Ticket } from "lucide-react";
import { CartBill, QtyStepper, cartTotals } from "@/components/cart-bill";
import { formatBaht } from "@/domain/money";
import { usePolling } from "@/lib/api-client";
import { cart, useCart } from "@/lib/cart";
import type { MenuCategory, MenuData, MenuFoodItem } from "@/lib/menu-types";
import { useMyOrders } from "@/lib/my-orders";

export function MenuClient() {
  // Refresh the menu every 30s so sold-out changes reach customers who are browsing.
  const { data, error, loading, reload } = usePolling<MenuData>("/api/menu", 30_000);
  const lines = useCart();
  const myOrders = useMyOrders();
  const [cat, setCat] = useState<number | "all">("all");

  const foods = useMemo(() => new Map((data?.foods ?? []).map((f) => [f.id, f])), [data]);
  useEffect(() => {
    if (data) cart.keepOnly(new Set(data.foods.map((f) => f.id)));
  }, [data]);

  const sections: { category: MenuCategory; items: MenuFoodItem[] }[] = (data?.categories ?? [])
    .filter((c) => cat === "all" || c.id === cat)
    .map((c) => ({ category: c, items: (data?.foods ?? []).filter((f) => f.categoryId === c.id) }))
    .filter((s) => s.items.length > 0);
  const { total, count } = cartTotals(lines, foods);
  const qtyOf = (id: number) => lines.find((l) => l.foodId === id)?.qty ?? 0;
  const shownCount = sections.reduce((n, s) => n + s.items.length, 0);

  return (
    <div className="mx-auto w-full max-w-6xl px-3 pb-36 sm:px-4 lg:pb-16">
      <section className="relative mt-3 overflow-hidden rounded-[16px] bg-rail" aria-labelledby="menu-h">
        <Image src="/menu/kaprao.webp" alt="" fill priority sizes="(min-width: 1152px) 1152px, 100vw" className="object-cover object-[50%_60%] opacity-75" />
        <div className="absolute inset-0 bg-gradient-to-t from-rail via-rail/70 to-rail/10" aria-hidden />
        <div className="relative flex min-h-[190px] flex-col justify-end p-5 sm:min-h-[260px] sm:p-8">
          <h1 id="menu-h" className="text-[2rem] font-bold leading-[1.08] text-white sm:text-5xl">
            <span className="block">สั่งจากมือถือ</span>
            <span className="block">ไม่ต้องยืนต่อคิว</span>
          </h1>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[0.95rem] text-rail-text">
            <li className="flex items-center gap-1.5"><Ticket aria-hidden size={16} /> ได้เลขคิวทันทีที่ยืนยัน</li>
            <li className="flex items-center gap-1.5"><BellRing aria-hidden size={16} /> หน้านี้แจ้งเมื่ออาหารพร้อม</li>
          </ul>
        </div>
      </section>

      {myOrders.length > 0 && (
        <Link
          href={`/order/${myOrders[0].token}`}
          className="group mt-3 flex items-center gap-3 rounded-[14px] bg-enamel px-4 py-3 text-white no-underline shadow-[var(--shadow-card)]"
        >
          <span className="queue-no text-3xl">{myOrders[0].orderNo}</span>
          <span className="flex-1 leading-tight">
            ติดตามออเดอร์ล่าสุดของคุณ
            <span className="block text-sm text-white/80">ดูสถานะและเวลารอ</span>
          </span>
          <ArrowRight aria-hidden size={20} className="transition-transform group-hover:translate-x-0.5" />
        </Link>
      )}

      <div className="sticky top-[84px] z-20 -mx-3 mt-4 bg-paper/95 px-3 py-2.5 sm:-mx-4 sm:px-4">
        <div className="flex gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none]" role="toolbar" aria-label="หมวดหมู่อาหาร">
          {[{ id: "all" as const, name: "ทั้งหมด" }, ...(data?.categories ?? [])].map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCat(c.id)}
              aria-pressed={cat === c.id}
              className={`h-10 shrink-0 rounded-full px-4 font-medium transition-colors ${
                cat === c.id ? "bg-ink text-white" : "bg-board text-ink hover:bg-kraft-soft"
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-2 lg:grid lg:grid-cols-[1fr_360px] lg:gap-8">
        <div>
          <h2 className="sr-only">เมนู {shownCount} รายการ</h2>
          {loading && !data && <MenuSkeleton />}
          {error && !data && (
            <div role="alert" className="rounded-[14px] bg-chili/10 p-4 text-chili-deep">
              {error.message}{" "}
              <button type="button" onClick={reload} className="font-semibold underline">ลองใหม่</button>
            </div>
          )}
          {sections.map(({ category, items }) => (
            <section key={category.id} className="mt-4 first:mt-2" aria-labelledby={`cat-${category.id}`}>
              <h3 id={`cat-${category.id}`} className="band text-lg font-bold">
                {category.name}
                <span className="num text-sm font-medium text-bill/80">{items.length} รายการ</span>
              </h3>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2" aria-label={`เมนู ${category.name}`}>
                {items.map((f) => (
                  <FoodRow key={f.id} food={f} qty={qtyOf(f.id)} />
                ))}
              </ul>
            </section>
          ))}
        </div>

        <aside className="hidden lg:block" aria-label="ตะกร้า">
          <div className="sticky top-[104px] mt-2 rounded-[16px] bg-bill p-5 shadow-[var(--shadow-card)]">
            <h2 className="flex items-center justify-between text-xl font-bold">
              <span className="flex items-center gap-2"><ShoppingBasket aria-hidden size={20} className="text-roast" /> ตะกร้า</span>
              {count > 0 && <span className="num rounded-full bg-board px-2.5 py-0.5 text-sm font-semibold">{count} ชิ้น</span>}
            </h2>
            <div className="mt-2">
              <CartBill lines={lines} foods={foods} />
            </div>
            {count > 0 && (
              <Link href="/checkout" className="mt-4 flex h-12 items-center justify-center gap-2 rounded-[12px] bg-chili font-display text-lg font-semibold text-white no-underline transition-colors hover:bg-chili-deep">
                ตรวจรายการและยืนยัน <ArrowRight aria-hidden size={18} />
              </Link>
            )}
          </div>
        </aside>
      </div>

      {count > 0 && (
        <div className="fixed inset-x-3 bottom-3 z-30 lg:hidden" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
          <Link
            href="/checkout"
            className="rise-in mx-auto flex h-16 max-w-md items-center gap-3 rounded-[16px] bg-rail pl-3 pr-4 text-rail-text no-underline shadow-[var(--shadow-float)]"
            data-testid="mobile-cart-bar"
          >
            <span className="num grid h-10 min-w-10 place-items-center rounded-[10px] bg-chili px-2 font-display text-lg font-bold text-white">{count}</span>
            <span className="flex-1 font-display text-lg font-semibold">ดูตะกร้า</span>
            <span className="num font-display text-xl font-bold text-white">{formatBaht(total)}</span>
          </Link>
        </div>
      )}
    </div>
  );
}

/** One dish on the board: text and the painted price on the left, the photo carrying the add button on the right. */
function FoodRow({ food: f, qty }: { food: MenuFoodItem; qty: number }) {
  return (
    <li
      className={`grid grid-cols-[1fr_auto] gap-3 rounded-[14px] bg-bill p-3 shadow-[var(--shadow-card)] ${qty > 0 ? "ring-2 ring-chili/70" : ""}`}
      data-testid="food-card"
    >
      <div className="flex min-w-0 flex-col">
        <h4 className="font-display text-[1.07rem] font-semibold leading-snug">{f.name}</h4>
        <p className="mt-0.5 line-clamp-2 text-sm leading-snug text-ink-soft">{f.description}</p>
        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
          <span className={`num font-display text-2xl font-bold ${f.isAvailable ? "text-roast" : "text-ink-soft"}`}>{formatBaht(f.priceSatang)}</span>
          {f.isAvailable && qty > 0 && <QtyStepper foodId={f.id} qty={qty} name={f.name} />}
        </div>
      </div>
      <div className="relative h-[116px] w-[116px] sm:h-[128px] sm:w-[128px]">
        <Image
          src={f.imagePath}
          alt={f.name}
          fill
          sizes="128px"
          className={`rounded-[12px] object-cover ${f.isAvailable ? "" : "grayscale opacity-50"}`}
        />
        {!f.isAvailable ? (
          <span className="absolute inset-x-2 top-1/2 -translate-y-1/2 rounded-[8px] bg-ink/85 py-1 text-center font-display text-sm font-semibold text-white">
            หมดแล้ว
          </span>
        ) : qty === 0 ? (
          <button
            type="button"
            onClick={() => cart.add(f.id)}
            className="absolute -bottom-1.5 -right-1.5 grid h-11 w-11 place-items-center rounded-full bg-chili text-white shadow-[var(--shadow-float)] ring-4 ring-bill transition-transform hover:bg-chili-deep active:scale-95"
            aria-label={`ใส่ ${f.name} ลงตะกร้า`}
          >
            <Plus aria-hidden size={22} strokeWidth={2.75} />
          </button>
        ) : (
          <span key={qty} className="pop-in num absolute -right-1.5 -top-1.5 grid h-8 min-w-8 place-items-center rounded-full bg-chili px-2 font-display font-bold text-white ring-4 ring-bill" aria-hidden>
            {qty}
          </span>
        )}
      </div>
    </li>
  );
}

function MenuSkeleton() {
  return (
    <ul className="mt-2 grid gap-3 sm:grid-cols-2" aria-hidden>
      {Array.from({ length: 6 }, (_, i) => (
        <li key={i} className="h-[140px] animate-pulse rounded-[14px] bg-board" />
      ))}
    </ul>
  );
}
