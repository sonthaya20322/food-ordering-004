"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { History, Plus, ShoppingBasket } from "lucide-react";
import { CartBill, QtyStepper, cartTotals } from "@/components/cart-bill";
import { formatBaht } from "@/domain/money";
import { usePolling } from "@/lib/api-client";
import { cart, useCart } from "@/lib/cart";
import type { MenuData, MenuFoodItem } from "@/lib/menu-types";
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

  const shown = (data?.foods ?? []).filter((f) => cat === "all" || f.categoryId === cat);
  const { total, count } = cartTotals(lines, foods);
  const qtyOf = (id: number) => lines.find((l) => l.foodId === id)?.qty ?? 0;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-32 lg:pb-12">
      {myOrders.length > 0 && (
        <Link
          href={`/order/${myOrders[0].token}`}
          className="mt-4 flex items-center gap-3 rounded-[6px] border border-enamel/30 bg-bill px-4 py-3 text-enamel no-underline shadow-[var(--shadow-slip)]"
        >
          <History aria-hidden size={18} />
          <span>
            ติดตามออเดอร์ล่าสุดของคุณ คิว <strong className="num font-display text-lg">{myOrders[0].orderNo}</strong>
          </span>
        </Link>
      )}

      <section className="mt-6">
        <h1 className="text-3xl font-bold leading-tight sm:text-4xl">สั่งจากมือถือ ไม่ต้องยืนต่อคิว</h1>
        <p className="mt-2 max-w-[60ch] text-ink-soft">เลือกเมนู ใส่ชื่อ แล้วรับเลขคิว เมื่ออาหารเสร็จหน้านี้จะแจ้งให้มารับที่หน้าร้าน</p>
      </section>

      <div className="sticky top-14 z-20 -mx-4 mt-5 border-b border-kraft/60 bg-paper/95 px-4 py-3">
        <div className="flex gap-2 overflow-x-auto" role="toolbar" aria-label="หมวดหมู่อาหาร">
          {[{ id: "all" as const, name: "ทั้งหมด" }, ...(data?.categories ?? [])].map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCat(c.id)}
              aria-pressed={cat === c.id}
              className={`shrink-0 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors ${
                cat === c.id ? "border-roast bg-roast text-white" : "border-roast/30 bg-bill text-roast hover:border-roast"
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 lg:grid lg:grid-cols-[1fr_360px] lg:gap-8">
        <div>
          {loading && !data && <MenuSkeleton />}
          {error && !data && (
            <div role="alert" className="rounded-[6px] bg-chili/10 p-4 text-chili-deep">
              {error.message}{" "}
              <button type="button" onClick={reload} className="font-semibold underline">ลองใหม่</button>
            </div>
          )}
          {data && (
            <h2 className="mb-3 flex items-baseline gap-2 text-lg font-bold">
              {cat === "all" ? "เมนูทั้งหมด" : (data.categories.find((c) => c.id === cat)?.name ?? "เมนู")}
              <span className="num text-sm font-normal text-ink-soft">{shown.length} รายการ</span>
            </h2>
          )}
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="เมนูอาหาร">
            {shown.map((f) => (
              <FoodCard key={f.id} food={f} qty={qtyOf(f.id)} />
            ))}
          </ul>
        </div>

        <aside className="hidden lg:block" aria-label="ตะกร้า">
          <div className="sticky top-32 rounded-[6px] bg-bill p-5 shadow-[var(--shadow-slip)]">
            <h2 className="flex items-center gap-2 text-xl font-bold">
              <ShoppingBasket aria-hidden size={20} /> ตะกร้าของคุณ
            </h2>
            <div className="mt-2">
              <CartBill lines={lines} foods={foods} />
            </div>
            {count > 0 && (
              <Link href="/checkout" className="mt-4 flex h-12 items-center justify-center rounded-[6px] bg-chili font-display text-lg font-semibold text-white no-underline hover:bg-chili-deep">
                ตรวจรายการและยืนยัน
              </Link>
            )}
          </div>
        </aside>
      </div>

      {count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-enamel bg-bill/98 p-3 lg:hidden">
          <Link
            href="/checkout"
            className="mx-auto flex h-14 max-w-md items-center justify-between rounded-[6px] bg-chili px-4 text-white no-underline active:bg-chili-deep"
            data-testid="mobile-cart-bar"
          >
            <span className="flex items-center gap-2">
              <ShoppingBasket aria-hidden size={20} />
              <span className="num">{count} ชิ้น</span>
            </span>
            <span className="font-display text-lg font-semibold">ดูตะกร้า</span>
            <span className="num font-display text-lg font-bold">{formatBaht(total)}</span>
          </Link>
        </div>
      )}
    </div>
  );
}

function FoodCard({ food: f, qty }: { food: MenuFoodItem; qty: number }) {
  return (
    <li className="flex flex-col overflow-hidden rounded-[6px] bg-bill shadow-[var(--shadow-slip)]" data-testid="food-card">
      <div className="relative aspect-[4/3] bg-kraft-soft">
        <Image
          src={f.imagePath}
          alt={f.name}
          fill
          sizes="(min-width: 1280px) 280px, (min-width: 640px) 45vw, 100vw"
          className={`object-cover ${f.isAvailable ? "" : "grayscale opacity-60"}`}
        />
        {!f.isAvailable && (
          <span className="stamp absolute left-3 top-3 bg-bill/90 text-chili">หมดแล้ว</span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="text-lg font-semibold leading-snug">{f.name}</h3>
        <p className="mt-1 flex-1 text-sm text-ink-soft">{f.description}</p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="num font-display text-xl font-bold text-roast">{formatBaht(f.priceSatang)}</span>
          {!f.isAvailable ? (
            <span className="text-sm text-ink-soft">สั่งไม่ได้ชั่วคราว</span>
          ) : qty > 0 ? (
            <QtyStepper foodId={f.id} qty={qty} name={f.name} />
          ) : (
            <button
              type="button"
              onClick={() => cart.add(f.id)}
              className="inline-flex h-10 items-center gap-1.5 rounded-[6px] bg-roast px-4 font-medium text-white hover:bg-ink active:bg-ink"
              aria-label={`ใส่ ${f.name} ลงตะกร้า`}
            >
              <Plus aria-hidden size={16} /> ใส่ตะกร้า
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

function MenuSkeleton() {
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-hidden>
      {Array.from({ length: 6 }, (_, i) => (
        <li key={i} className="h-72 animate-pulse rounded-[6px] bg-kraft-soft/60" />
      ))}
    </ul>
  );
}
