import type { Metadata } from "next";
import Link from "next/link";
import { BrandMark } from "@/components/site-header";
import { LoginClient } from "./login-client";

export const metadata: Metadata = { title: "เข้าสู่ระบบร้านค้า", robots: { index: false } };

export default function VendorLoginPage() {
  return (
    <div className="on-rail flex min-h-dvh flex-1 flex-col bg-rail text-rail-text">
      <header className="px-3 pt-3 sm:px-4">
        <div className="mx-auto flex h-16 max-w-md items-center">
          <Link href="/" className="no-underline" aria-label="ครัวตามสั่ง หน้าเมนู">
            <BrandMark tone="rail" />
          </Link>
        </div>
      </header>
      <main className="flex-1">
        <LoginClient />
      </main>
    </div>
  );
}
