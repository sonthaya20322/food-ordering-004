"use client";
import { CircleAlert, Minus, Plus, Trash2 } from "lucide-react";
import { formatBaht } from "@/domain/money";
import { MAX_QTY } from "@/domain/schemas";
import { cart, type CartLine } from "@/lib/cart";
import type { MenuFoodItem } from "@/lib/menu-types";

export function cartTotals(lines: CartLine[], foods: Map<number, MenuFoodItem>) {
  let total = 0;
  let count = 0;
  const soldOut: MenuFoodItem[] = [];
  for (const l of lines) {
    const f = foods.get(l.foodId);
    if (!f) continue;
    total += f.priceSatang * l.qty;
    count += l.qty;
    if (!f.isAvailable) soldOut.push(f);
  }
  return { total, count, soldOut };
}

export function QtyStepper({ foodId, qty, name }: { foodId: number; qty: number; name: string }) {
  return (
    <div className="inline-flex items-center rounded-full bg-board" role="group" aria-label={`จำนวน ${name}`}>
      <button
        type="button"
        onClick={() => cart.setQty(foodId, qty - 1)}
        className="grid h-10 w-10 place-items-center rounded-full text-roast hover:bg-kraft-soft active:bg-kraft"
        aria-label={qty === 1 ? `เอา ${name} ออก` : `ลดจำนวน ${name}`}
      >
        {qty === 1 ? <Trash2 aria-hidden size={16} /> : <Minus aria-hidden size={16} />}
      </button>
      <span className="num w-7 text-center font-display text-lg font-bold" aria-live="polite">{qty}</span>
      <button
        type="button"
        onClick={() => cart.setQty(foodId, qty + 1)}
        disabled={qty >= MAX_QTY}
        className="grid h-10 w-10 place-items-center rounded-full text-roast hover:bg-kraft-soft active:bg-kraft disabled:cursor-not-allowed disabled:opacity-40"
        aria-label={`เพิ่มจำนวน ${name}`}
      >
        <Plus aria-hidden size={16} />
      </button>
    </div>
  );
}

export function CartBill({ lines, foods }: { lines: CartLine[]; foods: Map<number, MenuFoodItem> }) {
  const { total, soldOut } = cartTotals(lines, foods);
  if (!lines.length) {
    return <p className="py-6 text-center text-ink-soft">ยังไม่มีรายการ เลือกเมนูที่อยากทานได้เลย</p>;
  }
  return (
    <div>
      <ul className="divide-y divide-dashed divide-kraft">
        {lines.map((l) => {
          const f = foods.get(l.foodId);
          if (!f) return null;
          return (
            <li key={l.foodId} className="flex items-center gap-3 py-3" data-testid="cart-line">
              <div className="min-w-0 flex-1">
                <p className={`font-medium leading-snug ${f.isAvailable ? "" : "text-ink-soft line-through"}`}>{f.name}</p>
                <p className="num text-sm text-ink-soft">
                  {formatBaht(f.priceSatang)} × {l.qty}
                  {!f.isAvailable && <span className="ml-2 font-semibold text-chili no-underline">หมดแล้ว</span>}
                </p>
              </div>
              <QtyStepper foodId={f.id} qty={l.qty} name={f.name} />
              <span className="num w-20 text-right font-semibold">{formatBaht(f.priceSatang * l.qty)}</span>
            </li>
          );
        })}
      </ul>
      {soldOut.length > 0 && (
        <p role="alert" className="mt-2 flex items-start gap-2 rounded-[12px] bg-chili/10 p-3 text-sm text-chili-deep">
          <CircleAlert aria-hidden size={18} className="mt-0.5 shrink-0" />
          {soldOut.map((f) => f.name).join(", ")} หมดแล้ว กรุณาเอาออกก่อนยืนยันออเดอร์
        </p>
      )}
      <div className="bill-rule mt-3 flex items-baseline justify-between pt-3">
        <span className="font-display text-lg font-semibold">รวมทั้งหมด</span>
        <span className="num font-display text-[1.75rem] font-bold text-roast" data-testid="cart-total">{formatBaht(total)}</span>
      </div>
    </div>
  );
}
