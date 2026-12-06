"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export type ApiError = { code: string; message: string; fields?: Record<string, string>; foodIds?: number[]; currentStatus?: string };
export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; error: ApiError };

/** A request that has not answered in this long is given up, so no button can spin forever. */
export const REQUEST_TIMEOUT_MS = 20_000;

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(new DOMException("no answer in time", "TimeoutError")), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(path, {
      signal: ctl.signal,
      ...init,
      headers: { ...(init.body ? { "content-type": "application/json" } : {}), ...init.headers },
      cache: "no-store",
    });
    const body = await res.json().catch(() => null);
    if (res.ok) return { ok: true, status: res.status, data: body as T };
    return { ok: false, status: res.status, error: body?.error ?? { code: `HTTP_${res.status}`, message: "ระบบขัดข้องชั่วคราว กรุณาลองใหม่" } };
  } catch (e) {
    if (e instanceof DOMException && e.name === "TimeoutError") {
      return { ok: false, status: 0, error: { code: "TIMEOUT", message: "ระบบตอบช้า กดอีกครั้งได้เลย (ไม่สั่งซ้ำ)" } };
    }
    return { ok: false, status: 0, error: { code: "NETWORK", message: "เชื่อมต่อไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่" } };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Poll an endpoint while the tab is visible, until `until(data)` returns true. Background tabs pause
 * (saves the shared DB's connection quota) and refresh at once when the tab comes back.
 */
export function usePolling<T>(path: string | null, intervalMs: number, until?: (d: T) => boolean) {
  const [state, setState] = useState<{ data: T | null; error: ApiError | null; status: number; loading: boolean }>({
    data: null, error: null, status: 0, loading: true,
  });
  const dataRef = useRef<T | null>(null);
  const untilRef = useRef(until);
  useEffect(() => {
    untilRef.current = until;
  });
  const load = useCallback(async () => {
    if (!path) return;
    const r = await apiFetch<T>(path);
    if (r.ok) dataRef.current = r.data;
    setState((s) => (r.ok ? { data: r.data, error: null, status: r.status, loading: false } : { ...s, error: r.error, status: r.status, loading: false }));
  }, [path]);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    if (!path) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let alive = true;
    const done = () => dataRef.current !== null && !!untilRef.current?.(dataRef.current);
    const loop = async () => {
      if (!alive) return;
      if (document.visibilityState === "visible") await loadRef.current();
      if (alive && !done()) timer = setTimeout(loop, intervalMs);
    };
    loop();
    const onVis = () => {
      if (!done() && document.visibilityState === "visible") loadRef.current();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [path, intervalMs]);

  return { ...state, reload: load };
}
