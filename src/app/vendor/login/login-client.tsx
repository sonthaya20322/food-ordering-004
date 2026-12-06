"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CircleAlert, LoaderCircle, Presentation, ShoppingBag, Store } from "lucide-react";
import { apiFetch } from "@/lib/api-client";

export function LoginClient() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [via, setVia] = useState<"form" | "demo">("form");
  const [demo, setDemo] = useState(false);
  const watchdog = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(watchdog.current), []);

  // A full page load (not a client-side transition) once the cookie is set: the board always
  // renders with the new session, and nothing can leave this page stuck on a spinner. If the
  // browser has not left within 10 s, unlock the buttons and say so instead of spinning forever.
  function enterBoard() {
    clearTimeout(watchdog.current);
    watchdog.current = setTimeout(() => {
      setBusy(false);
      setError("เข้าสู่ระบบแล้ว แต่เปิดหน้าร้านไม่สำเร็จ กดอีกครั้งหรือรีเฟรชหน้า");
    }, 10_000);
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- deliberate full load, see above
    window.location.assign("/vendor");
  }

  // Presentation buttons appear only when the server has DEMO_QUICK_LOGIN switched on.
  useEffect(() => {
    apiFetch<{ enabled: boolean }>("/api/vendor/demo-login").then((r) => setDemo(r.ok && r.data.enabled));
  }, []);

  async function quickLogin() {
    if (busy) return;
    setVia("demo");
    setBusy(true);
    setError(null);
    const r = await apiFetch("/api/vendor/demo-login", { method: "POST", body: "{}" });
    if (r.ok) return enterBoard();
    setBusy(false);
    setError(r.error.message);
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const fd = new FormData(e.currentTarget);
    const username = String(fd.get("username") ?? "").trim();
    const password = String(fd.get("password") ?? "");
    if (!username || !password) {
      setError("กรุณากรอกชื่อผู้ใช้และรหัสผ่าน");
      return;
    }
    setVia("form");
    setBusy(true);
    setError(null);
    const r = await apiFetch("/api/vendor/login", { method: "POST", body: JSON.stringify({ username, password }) });
    if (r.ok) return enterBoard();
    setBusy(false);
    setError(r.error.message);
  }

  return (
    <div className="mx-auto w-full max-w-md px-3 py-10 sm:px-4 sm:py-14">
      <div className="rounded-[20px] bg-bill p-6 text-ink shadow-[var(--shadow-float)] sm:p-7">
        <h1 className="text-[1.9rem] font-bold leading-tight">เข้าสู่ระบบร้านค้า</h1>
        <p className="mt-1 text-ink-soft">สำหรับแม่ครัวและพนักงานหน้าร้านเท่านั้น</p>
        <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="username" className="font-medium">ชื่อผู้ใช้</label>
            <input id="username" name="username" autoComplete="username" required maxLength={40}
              className="mt-1.5 h-12 w-full rounded-[12px] border-2 border-kraft-soft bg-white px-4 outline-none transition-colors focus:border-enamel" />
          </div>
          <div>
            <label htmlFor="password" className="font-medium">รหัสผ่าน</label>
            <input id="password" name="password" type="password" autoComplete="current-password" required maxLength={200}
              className="mt-1.5 h-12 w-full rounded-[12px] border-2 border-kraft-soft bg-white px-4 outline-none transition-colors focus:border-enamel" />
          </div>
          {error && (
            <p role="alert" className="flex items-start gap-2 rounded-[12px] bg-chili/10 p-3 text-sm text-chili-deep">
              <CircleAlert aria-hidden size={18} className="mt-0.5 shrink-0" /> {error}
            </p>
          )}
          <button type="submit" disabled={busy}
            className="flex h-13 w-full items-center justify-center gap-2 rounded-[12px] bg-ink font-display text-lg font-semibold text-white transition-[filter] hover:brightness-150 disabled:opacity-60">
            {busy && via === "form" && <LoaderCircle aria-hidden size={18} className="animate-spin" />} เข้าสู่ระบบ
          </button>
        </form>
      </div>

      {demo && (
        <section aria-labelledby="demo-h" className="mt-4 rounded-[20px] bg-rail-up p-5">
          <h2 id="demo-h" className="flex items-center gap-2 font-display text-lg font-bold text-white">
            <Presentation aria-hidden size={19} /> โหมดนำเสนอ
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <button type="button" onClick={quickLogin} disabled={busy}
              className="flex h-13 items-center justify-center gap-2 rounded-[12px] bg-chili font-display text-lg font-semibold text-white transition-colors hover:bg-chili-deep disabled:opacity-60">
              {busy && via === "demo" ? <LoaderCircle aria-hidden size={18} className="animate-spin" /> : <Store aria-hidden size={18} />} เข้าเป็นร้านค้า
            </button>
            <Link href="/" className="flex h-13 items-center justify-center gap-2 rounded-[12px] bg-bill font-display text-lg font-semibold text-ink no-underline transition-colors hover:bg-board">
              <ShoppingBag aria-hidden size={18} /> ไปหน้าลูกค้า
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
