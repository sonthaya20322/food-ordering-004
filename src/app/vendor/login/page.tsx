import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { LoginClient } from "./login-client";

export const metadata: Metadata = { title: "เข้าสู่ระบบร้านค้า", robots: { index: false } };

export default function VendorLoginPage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <LoginClient />
      </main>
    </>
  );
}
