"use client";
// Cart lives in localStorage and holds only ids + quantities. Names and prices always come from
// the latest server menu; the server re-prices everything again at checkout.
import { useSyncExternalStore } from "react";
import { MAX_LINES, MAX_QTY } from "@/domain/schemas";

export type CartLine = { foodId: number; qty: number };
const KEY = "fo004_cart";
const EMPTY: CartLine[] = [];
const listeners = new Set<() => void>();
let snapshot: CartLine[] | null = null;

function read(): CartLine[] {
  if (snapshot) return snapshot;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    // Anything edited by hand is cleaned here: bad lines dropped, duplicates merged, quantities capped.
    const merged = new Map<number, number>();
    for (const l of Array.isArray(raw) ? raw : []) {
      if (!Number.isInteger(l?.foodId) || l.foodId <= 0 || !Number.isInteger(l?.qty) || l.qty < 1) continue;
      merged.set(l.foodId, Math.min((merged.get(l.foodId) ?? 0) + l.qty, MAX_QTY));
    }
    snapshot = [...merged].slice(0, MAX_LINES).map(([foodId, qty]) => ({ foodId, qty }));
  } catch {
    snapshot = [];
  }
  return snapshot;
}

function write(next: CartLine[]) {
  snapshot = next;
  localStorage.setItem(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      snapshot = null;
      l();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

export function useCart(): CartLine[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

export const cart = {
  add(foodId: number) {
    const lines = read();
    const hit = lines.find((l) => l.foodId === foodId);
    if (hit) return cart.setQty(foodId, hit.qty + 1);
    if (lines.length >= MAX_LINES) return false;
    write([...lines, { foodId, qty: 1 }]);
    return true;
  },
  setQty(foodId: number, qty: number) {
    if (qty <= 0) return cart.remove(foodId);
    write(read().map((l) => (l.foodId === foodId ? { ...l, qty: Math.min(qty, MAX_QTY) } : l)));
    return qty <= MAX_QTY;
  },
  remove(foodId: number) {
    write(read().filter((l) => l.foodId !== foodId));
    return true;
  },
  /** Drop lines whose food no longer exists on the menu. */
  keepOnly(ids: Set<number>) {
    const lines = read();
    const kept = lines.filter((l) => ids.has(l.foodId));
    if (kept.length !== lines.length) write(kept);
  },
  clear() {
    write([]);
  },
};
