"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, CircleAlert, LoaderCircle, ShoppingBag, UtensilsCrossed } from "lucide-react";
import { CartBill, cartTotals } from "@/components/cart-bill";
import { ORDER_TYPE_LABEL, ORDER_TYPES, type OrderType } from "@/domain/order-status";
import { customerNameSchema, NAME_MAX } from "@/domain/schemas";
import { apiFetch, usePolling } from "@/lib/api-client";
import { cart, useCart } from "@/lib/cart";
import type { MenuData } from "@/lib/menu-types";
import { rememberOrder } from "@/lib/my-orders";

const KEY_STORE = "fo004_checkout_key";

/** One key per checkout attempt; reused on retry so a dropped connection never creates a 2nd order. */
function checkoutKey(): string {
  let k = sessionStorage.getItem(KEY_STORE);
  if (!k) {
    k = crypto.randomUUID();
    sessionStorage.setItem(KEY_STORE, k);
  }
  return k;
}

type Created = { orderNo: string; trackingToken: string; totalSatang: number };

export function CheckoutClient() {
  const { data, reload } = usePolling<MenuData>("/api/menu", 30_000);
  const lines = useCart();
  const foods = useMemo(() => new Map((data?.foods ?? []).map((f) => [f.id, f])), [data]);
  const { count, soldOut } = cartTotals(lines, foods);
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [orderType, setOrderType] = useState<OrderType>("DineIn");

  // Coming back with the browser's back button can restore this page exactly as it was left,
  // spinner included: unlock it. (A fresh load, which is how the order page opens, starts clean.)
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) setBusy(false);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  // Items that are no longer on the menu can never be ordered: drop them instead of blocking checkout.
  useEffect(() => {
    if (data) cart.keepOnly(new Set(data.foods.map((f) => f.id)));
  }, [data]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setFormError(null);
    const parsed = customerNameSchema.safeParse(name);
    if (!parsed.success) {
      setNameError(parsed.error.issues[0].message);
      return;
    }
    setNameError(null);
    if (!count || soldOut.length) return;
    setBusy(true);
    const r = await apiFetch<Created>("/api/orders", {
      method: "POST",
      body: JSON.stringify({ customerName: parsed.data, items: lines, orderType, idempotencyKey: checkoutKey() }),
    });
    if (r.ok) {
      sessionStorage.removeItem(KEY_STORE);
      rememberOrder({ token: r.data.trackingToken, orderNo: r.data.orderNo, placedAt: new Date().toISOString() });
      cart.clear();
      // Full load, not a client transition: Next keeps this page's state alive for the next visit,
      // and a kept "busy" would greet the customer's next order with a dead, spinning button.
      window.location.replace(`/order/${r.data.trackingToken}`);
      return;
    }
    setBusy(false);
    if (r.error.code === "UNAVAILABLE") {
      // The menu changed under the customer: start a fresh attempt after they fix the cart.
      sessionStorage.removeItem(KEY_STORE);
      await reload();
    }
    if (r.error.code === "UNKNOWN_FOOD") {
      sessionStorage.removeItem(KEY_STORE);
      for (const id of r.error.foodIds ?? []) cart.remove(id);
      await reload();
      setFormError("เอารายการที่ไม่มีในเมนูแล้วออกจากตะกร้าให้แล้ว ตรวจรายการแล้วกดยืนยันอีกครั้ง");
      return;
    }
    if (r.error.fields?.customerName) setNameError(r.error.fields.customerName);
    setFormError(r.error.message);
  }

  return (
    <div className="mx-auto w-full max-w-xl px-3 pb-16 sm:px-4">
      <Link href="/" className="mt-5 inline-flex h-10 items-center gap-1 rounded-[10px] pr-3 font-medium text-enamel no-underline hover:underline">
        <ChevronLeft aria-hidden size={20} /> กลับไปเลือกเมนู
      </Link>
      <h1 className="mt-1 text-[2rem] font-bold leading-tight">ตรวจรายการ</h1>

      <form onSubmit={submit} noValidate className="mt-4 space-y-3">
        <section className="rounded-[16px] bg-bill p-5 shadow-[var(--shadow-card)]" aria-label="รายการที่สั่ง">
          {data ? <CartBill lines={lines} foods={foods} /> : <div className="h-24 animate-pulse rounded-[12px] bg-board" />}
        </section>

        <fieldset className="rounded-[16px] bg-bill p-5 shadow-[var(--shadow-card)]">
          <legend className="sr-only">ทานที่ร้านหรือกลับบ้าน</legend>
          <p aria-hidden className="font-display text-lg font-semibold">ทานที่ร้านหรือกลับบ้าน</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {ORDER_TYPES.map((t) => {
              const Icon = t === "DineIn" ? UtensilsCrossed : ShoppingBag;
              const on = orderType === t;
              return (
                <label key={t} className={`flex h-13 cursor-pointer items-center justify-center gap-2 rounded-[12px] border-2 font-display text-lg font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-enamel ${
                  on ? "border-ink bg-ink text-white" : "border-kraft-soft bg-white text-ink hover:border-kraft"
                }`}>
                  <input type="radio" name="orderType" value={t} checked={on} onChange={() => setOrderType(t)} className="sr-only" />
                  <Icon aria-hidden size={18} /> {ORDER_TYPE_LABEL[t]}
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="rounded-[16px] bg-bill p-5 shadow-[var(--shadow-card)]">
          <label htmlFor="customerName" className="font-display text-lg font-semibold">
            ชื่อสำหรับเรียกรับอาหาร
          </label>
          <p id="name-hint" className="text-sm text-ink-soft">ใช้ชื่อเล่นได้ ชื่อนี้จะขึ้นบนจอเรียกคิวคู่กับเลขคิว</p>
          <input
            id="customerName"
            name="customerName"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={NAME_MAX}
            autoComplete="nickname"
            aria-invalid={!!nameError}
            aria-describedby={nameError ? "name-error" : "name-hint"}
            className={`mt-3 h-13 w-full rounded-[12px] border-2 bg-white px-4 text-lg outline-none transition-colors placeholder:text-[#7a6a5d] focus:border-enamel ${nameError ? "border-chili" : "border-kraft-soft"}`}
            placeholder="เช่น ต้น"
          />
          {nameError && (
            <p id="name-error" className="mt-1 text-sm font-medium text-chili-deep">{nameError}</p>
          )}
        </div>

        {formError && (
          <p role="alert" className="flex items-start gap-2 rounded-[12px] bg-chili/10 p-3 text-chili-deep">
            <CircleAlert aria-hidden size={18} className="mt-0.5 shrink-0" />
            {formError}
          </p>
        )}

        <button
          type="submit"
          disabled={busy || !count || soldOut.length > 0}
          className="flex h-14 w-full items-center justify-center gap-2 rounded-[14px] bg-chili font-display text-xl font-semibold text-white shadow-[var(--shadow-card)] transition-colors hover:bg-chili-deep disabled:cursor-not-allowed disabled:bg-st-completed disabled:shadow-none"
        >
          {busy && <LoaderCircle aria-hidden className="animate-spin" size={20} />}
          {busy ? "กำลังส่งออเดอร์" : "ยืนยันสั่งอาหาร"}
        </button>
        {!count && data && <p className="text-center text-sm text-ink-soft">ตะกร้ายังว่าง</p>}
      </form>
    </div>
  );
}
