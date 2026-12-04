"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CircleAlert, LoaderCircle, Store } from "lucide-react";
import { apiFetch } from "@/lib/api-client";

export function LoginClient() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
    setBusy(true);
    setError(null);
    const r = await apiFetch("/api/vendor/login", { method: "POST", body: JSON.stringify({ username, password }) });
    if (r.ok) {
      router.replace("/vendor");
      router.refresh();
      return;
    }
    setBusy(false);
    setError(r.error.message);
  }

  return (
    <div className="mx-auto w-full max-w-sm px-4 py-12">
      <div className="rounded-[6px] bg-bill p-6 shadow-[var(--shadow-slip)]">
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Store aria-hidden size={24} className="text-roast" /> เข้าสู่ระบบร้านค้า
        </h1>
        <p className="mt-1 text-sm text-ink-soft">สำหรับแม่ครัวและพนักงานหน้าร้านเท่านั้น</p>
        <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
          <div>
            <label htmlFor="username" className="font-medium">ชื่อผู้ใช้</label>
            <input id="username" name="username" autoComplete="username" required maxLength={40}
              className="mt-1 h-11 w-full rounded-[6px] border-2 border-kraft bg-white px-3 outline-none focus:border-enamel" />
          </div>
          <div>
            <label htmlFor="password" className="font-medium">รหัสผ่าน</label>
            <input id="password" name="password" type="password" autoComplete="current-password" required maxLength={200}
              className="mt-1 h-11 w-full rounded-[6px] border-2 border-kraft bg-white px-3 outline-none focus:border-enamel" />
          </div>
          {error && (
            <p role="alert" className="flex items-start gap-2 rounded-[6px] bg-chili/10 p-3 text-sm text-chili-deep">
              <CircleAlert aria-hidden size={18} className="mt-0.5 shrink-0" /> {error}
            </p>
          )}
          <button type="submit" disabled={busy}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-[6px] bg-roast font-display text-lg font-semibold text-white hover:bg-ink disabled:opacity-60">
            {busy && <LoaderCircle aria-hidden size={18} className="animate-spin" />} เข้าสู่ระบบ
          </button>
        </form>
      </div>
    </div>
  );
}
