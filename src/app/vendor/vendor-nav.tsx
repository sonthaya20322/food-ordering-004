"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { LogOut, Monitor, QrCode, ReceiptText, Soup } from "lucide-react";
import { apiFetch } from "@/lib/api-client";

const LINKS = [
  { href: "/vendor", label: "ออเดอร์", icon: ReceiptText },
  { href: "/vendor/menu", label: "เมนูหมด", icon: Soup },
  { href: "/vendor/qr", label: "โปสเตอร์ QR", icon: QrCode },
];

export function VendorNav() {
  const path = usePathname();
  const router = useRouter();

  // A page restored by the back button after logout must not show vendor screens: re-check the session.
  useEffect(() => {
    const check = async () => {
      const r = await apiFetch("/api/vendor/me");
      if (r.status === 401) router.replace("/vendor/login");
    };
    check();
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) check();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, [router]);

  return (
    <>
      {LINKS.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
          className={`flex h-10 items-center gap-1.5 rounded-[10px] px-2.5 no-underline transition-colors ${path === href ? "bg-bill font-semibold text-ink" : "text-rail-text hover:bg-rail-line"}`}>
          <Icon aria-hidden size={17} /> <span className="hidden sm:inline">{label}</span>
          <span className="sr-only sm:hidden">{label}</span>
        </Link>
      ))}
      <a href="/board" target="_blank" rel="noopener" className="flex h-10 items-center gap-1.5 rounded-[10px] px-2.5 text-rail-text no-underline transition-colors hover:bg-rail-line">
        <Monitor aria-hidden size={17} /> <span className="hidden md:inline">จอเรียกคิว</span>
        <span className="sr-only md:hidden">จอเรียกคิว</span>
      </a>
      <button type="button"
        onClick={async () => {
          await apiFetch("/api/vendor/logout", { method: "POST", body: "{}" });
          router.replace("/vendor/login");
        }}
        className="flex h-10 items-center gap-1.5 rounded-[10px] px-2.5 text-rail-soft transition-colors hover:bg-rail-line hover:text-rail-text">
        <LogOut aria-hidden size={17} /> <span className="hidden md:inline">ออกจากระบบ</span>
        <span className="sr-only md:hidden">ออกจากระบบ</span>
      </button>
    </>
  );
}
