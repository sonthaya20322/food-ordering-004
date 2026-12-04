"use client";
// Orders this device placed today, so a customer can reopen tracking after closing the tab.
import { useSyncExternalStore } from "react";

export type MyOrder = { token: string; orderNo: string; placedAt: string };
const KEY = "fo004_orders";
const EMPTY: MyOrder[] = [];
let snapshot: MyOrder[] | null = null;
const listeners = new Set<() => void>();

function read(): MyOrder[] {
  if (snapshot) return snapshot;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    const dayAgo = Date.now() - 24 * 3600 * 1000;
    snapshot = Array.isArray(raw)
      ? raw.filter((o) => typeof o?.token === "string" && /^[A-Za-z0-9_-]{43}$/.test(o.token) && Date.parse(o.placedAt) > dayAgo).slice(0, 10)
      : [];
  } catch {
    snapshot = [];
  }
  return snapshot;
}

export function rememberOrder(o: MyOrder) {
  const next = [o, ...read().filter((x) => x.token !== o.token)].slice(0, 10);
  snapshot = next;
  localStorage.setItem(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
}

export function useMyOrders(): MyOrder[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => EMPTY,
  );
}
